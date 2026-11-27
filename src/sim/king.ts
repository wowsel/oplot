/**
 * The king: one unit of the player's side that the player moves himself. He strikes by himself at
 * whoever is nearest, rushes on command, and returns some time after a fall.
 */
import { CASTLE_SPOT, fitsPrefer, type AbilityDef, type KingDef, type UnitAttackDef } from './defs';
import type { Reject } from './commands';
import { addEffect, holdStruck } from './effects';
import { frameOf, wallBetween, type Frame } from './frame';
import { dist } from './geometry';
import { activeMods, type ActiveMod } from './mods/active';
import { recordIn } from './mods/flags';
import { stat } from './mods/stats';
import { nudge } from './movement';
import { liveDamageIn } from './mods/events';
import { blowDamage, kingRespawnTicks, unitStats } from './rules';
import { KING_ID, emit, type GameState, type KingState, type UnitState } from './state';
import { TICKS_PER_SECOND, ticks } from './time';
import { launch } from './projectiles';
import { airborne, damageUnit, gapTo, nearestEnemies, speedOf, unitById } from './units';
import type { World } from './world';

export const newKingState = (): KingState => ({
  onField: false, moveX: 0, moveY: 0, faceX: 0, faceY: 1, abilityCooldown: 0, dash: null, respawnTicks: null, felledBy: null, fallsTonight: 0,
});

/** The king's weapon: his unit's attack, unless a modifier puts another in its place. */
export function kingWeapon(state: GameState, world: World, king: KingDef, mods: readonly ActiveMod[] = activeMods(state, world)): UnitAttackDef {
  return recordIn(mods, 'king.weapon', world.content.units[king.unit].attack);
}

export function kingAbility(state: GameState, world: World, king: KingDef, mods: readonly ActiveMod[] = activeMods(state, world)): AbilityDef {
  return recordIn(mods, 'king.ability', king.ability);
}

/** What the ability deals now, before modifiers: by the castle's level where the ability grows with it. */
export function abilityDamage(state: GameState, ability: AbilityDef): number {
  return ability.damageByLevel?.[state.buildings[CASTLE_SPOT].level - 1] ?? ability.damage;
}

/** The king's unit, while he is on the field. */
export function kingOf(state: GameState): UnitState | undefined {
  return state.king.onField ? unitById(state, KING_ID) : undefined;
}

/** Puts the king on the field at the land's starting point, in full health. Does nothing in a game without a king. */
export function placeKing(state: GameState, world: World): UnitState | undefined {
  const king = world.content.king;
  if (!king) return undefined;
  const def = world.content.units[king.unit];
  const stats = unitStats(state, world, def, kingWeapon(state, world, king));
  const { kingStart } = world.land;
  const unit: UnitState = {
    id: KING_ID,
    kind: def.id,
    side: def.side,
    x: kingStart.x,
    y: kingStart.y,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    speed: stats.speed,
    damage: stats.damage,
    cooldown: 0,
    attacking: false,
    effects: [],
    enemy: null,
    soldier: null,
  };
  state.units.push(unit);
  state.king.onField = true;
  state.king.respawnTicks = null;
  state.king.dash = null;
  return unit;
}

/**
 * The king as a night or a day begins: back on the field if he was down, in full health, his
 * numbers brought up to date with the modifiers in force, his ability ready.
 */
export function restoreKing(state: GameState, world: World): void {
  const king = world.content.king;
  const u = kingOf(state) ?? placeKing(state, world);
  if (!king || !u) return;
  const def = world.content.units[king.unit];
  const stats = unitStats(state, world, def, kingWeapon(state, world, king));
  u.maxHp = stats.maxHp;
  u.hp = stats.maxHp;
  u.speed = stats.speed;
  u.damage = stats.damage;
  u.cooldown = 0;
  u.attacking = false;
  u.effects = [];
  state.king.abilityCooldown = 0;
  state.king.dash = null;
  delete state.king.volley;
}

/** Takes the direction the player holds. A longer vector is cut to length 1; (0, 0) stops the king. */
export function setKingMove(state: GameState, x: number, y: number): Reject | null {
  if (state.phase !== 'day' && state.phase !== 'night') return 'wrong-phase';
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 'bad-direction';
  const len = Math.hypot(x, y);
  state.king.moveX = len > 1 ? x / len : x;
  state.king.moveY = len > 1 ? y / len : y;
  return null;
}

/**
 * Starts the king's ability: a rush in the direction he moves in, or faces when he stands — or a
 * volley, which the command only readies: the next step looses it. No command deals damage by itself.
 */
export function useAbility(state: GameState, world: World): Reject | null {
  if (state.phase !== 'night') return 'wrong-phase';
  const k = state.king;
  const king = world.content.king;
  const u = kingOf(state);
  if (!king || !u) return 'king-down';
  if (k.dash || k.volley || k.abilityCooldown > 0) return 'not-ready';
  const ability = kingAbility(state, world, king);
  if (ability.kind === 'volley') {
    // What strengthens the king's blows strengthens his volley, and what shortens the wait shortens it.
    const damage = Math.max(0, stat(state, world, 'unit.damage', abilityDamage(state, ability), { unit: u.kind, side: u.side }));
    k.volley = { damage };
    k.abilityCooldown = Math.max(1, ticks(stat(state, world, 'king.abilityCooldownSec', ability.cooldownSec)));
    return null;
  }
  const len = Math.hypot(k.moveX, k.moveY);
  if (len > 0) { k.faceX = k.moveX / len; k.faceY = k.moveY / len; }
  const steps = Math.max(1, ticks(ability.durationSec));
  // What strengthens the king's blows strengthens his rush, and what shortens the wait shortens it.
  const subject = { unit: u.kind, side: u.side };
  const damage = Math.max(0, stat(state, world, 'unit.damage', abilityDamage(state, ability), subject));
  k.dash = { ticksLeft: steps, dx: (k.faceX * ability.distance) / steps, dy: (k.faceY * ability.distance) / steps, damage, hit: [] };
  k.abilityCooldown = Math.max(steps, ticks(stat(state, world, 'king.abilityCooldownSec', ability.cooldownSec)));
  // One step longer than the rush: the blows of its last step still find him untouchable.
  u.effects.push({ kind: 'rush', ticksLeft: steps + 1 });
  emit(state, { type: 'abilityUsed', unitId: u.id, ability: ability.kind, dirX: k.faceX, dirY: k.faceY });
  return null;
}

/** Moves the king for one step: along his rush while it lasts, otherwise where the player holds. */
export function moveKing(state: GameState, world: World, frame: Frame): void {
  const k = state.king;
  const u = kingOf(state);
  if (!u) return;
  if (k.dash) {
    nudge(world, frame, u, k.dash.dx, k.dash.dy);
    return;
  }
  const len = Math.hypot(k.moveX, k.moveY);
  if (len === 0) return;
  const speed = speedOf(u);
  nudge(world, frame, u, (k.moveX * speed) / TICKS_PER_SECOND, (k.moveY * speed) / TICKS_PER_SECOND);
  k.faceX = k.moveX / len;
  k.faceY = k.moveY / len;
}

/** The king's blows of this step: the hits of his rush, or a swing of his weapon at the nearest enemy. */
export function kingStrikes(state: GameState, world: World, mods: readonly ActiveMod[] = activeMods(state, world)): void {
  const k = state.king;
  const king = world.content.king;
  const u = kingOf(state);
  if (!king || !u || u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown -= 1;
  if (k.abilityCooldown > 0) k.abilityCooldown -= 1;
  const enemies = state.units.filter((e) => e.side === 'enemy' && e.hp > 0);

  if (k.volley) looseVolley(state, world, king, u, enemies, mods);

  const ability = k.dash ? kingAbility(state, world, king, mods) : null;
  if (k.dash && ability?.kind === 'dash') {
    u.attacking = false;
    const dash = k.dash;
    // Those nearest to him first: where the rush may take only so many, it takes those it meets.
    const onTheWay = enemies
      .filter((e) => !dash.hit.includes(e.id) && !airborne(world, e) && gapTo(world, u, e) <= ability.width)
      .sort((a, b) => dist(u, a) - dist(u, b) || a.id - b.id);
    for (const e of onTheWay) {
      if (dash.hit.length >= (ability.maxTargets ?? Infinity)) break;
      dash.hit.push(e.id);
      // Thrown straight away from the king; one standing on the very same spot, along the rush.
      const d = dist(u, e);
      const ax = d > 0 ? (e.x - u.x) / d : k.faceX, ay = d > 0 ? (e.y - u.y) / d : k.faceY;
      const steps = Math.max(1, ticks(ability.knockbackSec));
      e.effects = e.effects.filter((f) => f.kind !== 'knockback');
      e.effects.push({ kind: 'knockback', ticksLeft: steps, dx: (ax * ability.knockback) / steps, dy: (ay * ability.knockback) / steps });
      // Every hit of the rush is a blow of his: what strengthens a blow where he stands strengthens it.
      damageUnit(state, world, e.id, liveDamageIn(state, world, mods, u, e, dash.damage), ability.damageType, { unitId: u.id, via: 'ability' }, mods);
    }
    dash.ticksLeft -= 1;
    if (dash.ticksLeft <= 0) k.dash = null;
    return;
  }

  const weapon = kingWeapon(state, world, king, mods);
  if (weapon.projectileSpeed !== undefined) {
    // A weapon that shoots: at the one within range that is nearest to the castle, over his own walls as the soldiers shoot.
    u.attacking = false;
    // He shoots standing: while the player holds him to a walk he draws no bow, and so nothing holds
    // his feet. A shot loosed just before the walk still holds them for its moment, as it did.
    if (k.moveX !== 0 || k.moveY !== 0) return;
    // What flies first: nobody but those who shoot will bring it down.
    const rules = weapon.prefer;
    const target = nearestEnemies(state, world, u, { range: weapon.range, air: 'first', by: 'castle', ...(rules ? { prefer: (e: UnitState): boolean => fitsPrefer(rules, world.content.units[e.kind]) } : {}) }).at(0);
    if (!target || u.cooldown > 0) return;
    const d = dist(u, target);
    if (d > 0) { k.faceX = (target.x - u.x) / d; k.faceY = (target.y - u.y) / d; }
    const damage = blowDamage(state, world, u, weapon, target, mods);
    const shot = launch(state, world, { source: { unitId: u.id, via: 'attack' }, from: u, speed: weapon.projectileSpeed, damage, damageType: weapon.damageType, ...(weapon.draws ? { draws: weapon.draws } : {}) }, target);
    // The air is full: he stays ready, as a soldier does.
    if (!shot) return;
    u.attacking = true;
    emit(state, { type: 'unitShot', unitId: u.id, projectileId: shot.id, targetId: target.id });
    u.cooldown = ticks(weapon.intervalSec);
    // The shot holds his own feet for a moment.
    if (weapon.recoil) addEffect(u, { kind: 'slow', ticksLeft: Math.max(1, ticks(weapon.recoil.sec)), mul: weapon.recoil.slowMul });
    return;
  }
  // His blade does not reach through a standing wall.
  const frame = frameOf(state, world);
  const open = (e: UnitState): boolean => !wallBetween(world, frame, u, e);
  const nearest = nearestEnemies(state, world, u, { range: weapon.range, count: 12 }).find(open);
  u.attacking = nearest !== undefined;
  if (!nearest || u.cooldown > 0) return;
  const d = dist(u, nearest);
  if (d > 0) { k.faceX = (nearest.x - u.x) / d; k.faceY = (nearest.y - u.y) / d; }
  // Everyone within reach inside the swing; a weapon without a swing hits the nearest alone.
  const half = weapon.arcDeg === undefined ? -1 : Math.cos((weapon.arcDeg / 2) * (Math.PI / 180));
  const inSwing = enemies.filter((e) => {
    if (e === nearest) return true;
    if (airborne(world, e)) return false;
    if (weapon.arcDeg === undefined || gapTo(world, u, e) > weapon.range || !open(e)) return false;
    const de = dist(u, e);
    return de === 0 || ((e.x - u.x) * k.faceX + (e.y - u.y) * k.faceY) / de >= half;
  });
  // A blade takes only so many at a swing: the nearest of them.
  const targets = weapon.maxTargets === undefined || inSwing.length <= weapon.maxTargets
    ? inSwing
    : [...inSwing].sort((a, b) => gapTo(world, u, a) - gapTo(world, u, b) || a.id - b.id).slice(0, weapon.maxTargets);
  emit(state, { type: 'unitStruck', unitId: u.id, targetIds: targets.map((e) => e.id) });
  for (const e of targets) {
    const taken = damageUnit(state, world, e.id, blowDamage(state, world, u, weapon, e, mods), weapon.damageType, { unitId: u.id, via: 'attack' }, mods);
    if (taken > 0) holdStruck(state, world, u, weapon, e, mods);
  }
  u.cooldown = ticks(weapon.intervalSec);
}

/**
 * Looses the volley a command readied: at everyone within range in the cone, the nearest first, through
 * walls. The direction is taken now, from where the enemies stand on this step: towards the nearest
 * within range, or the way the king faces when there is none.
 */
function looseVolley(
  state: GameState, world: World, king: KingDef, u: UnitState, enemies: readonly UnitState[], mods: readonly ActiveMod[],
): void {
  const k = state.king;
  const { damage } = k.volley!;
  delete k.volley;
  const ability = kingAbility(state, world, king, mods);
  if (ability.kind !== 'volley') return;
  const nearest = nearestEnemies(state, world, u, { range: ability.range, air: 'any' }).at(0);
  if (nearest) {
    const d = dist(u, nearest);
    if (d > 0) { k.faceX = (nearest.x - u.x) / d; k.faceY = (nearest.y - u.y) / d; }
  }
  const half = Math.cos((ability.arcDeg / 2) * (Math.PI / 180));
  const inCone = enemies
    .filter((e) => {
      if (gapTo(world, u, e) > ability.range) return false;
      const de = dist(u, e);
      return de === 0 || ((e.x - u.x) * k.faceX + (e.y - u.y) * k.faceY) / de >= half;
    })
    .sort((a, b) => gapTo(world, u, a) - gapTo(world, u, b) || a.id - b.id)
    .slice(0, ability.maxTargets ?? Infinity);
  emit(state, { type: 'abilityUsed', unitId: u.id, ability: ability.kind, dirX: k.faceX, dirY: k.faceY });
  for (const e of inCone) {
    damageUnit(state, world, e.id, liveDamageIn(state, world, mods, u, e, damage), ability.damageType, { unitId: u.id, via: 'ability' }, mods);
  }
}

/** Notices that the king has fallen, and brings him back when his time away is over. */
export function kingFate(state: GameState, world: World): void {
  const k = state.king;
  if (k.onField) {
    if (unitById(state, KING_ID)) return;
    k.onField = false;
    k.dash = null;
    delete k.volley;
    k.respawnTicks = kingRespawnTicks(state, world);
    k.fallsTonight += 1;
    emit(state, { type: 'kingFell', source: k.felledBy ?? { via: 'effect' } });
    k.felledBy = null;
    return;
  }
  if (k.respawnTicks === null) return;
  k.respawnTicks -= 1;
  if (k.respawnTicks > 0) return;
  restoreKing(state, world);
  emit(state, { type: 'kingReturned' });
}
