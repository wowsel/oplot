import { dist, distToRect, leftAt, pointAt } from './geometry';
import { isBlocked } from './grid';
import { unitStats } from './rules';
import type { ActiveMod } from './mods/active';
import { interceptUnitDamage } from './mods/hooks';
import { KING_ID, NOT_MEASURED, emit, type DamageSource, type GameState, type UnitState } from './state';
import type { DamageType, Rect, Vec } from './defs';
import { laneFor, type World } from './world';

/**
 * Brings an enemy through a gate, `offset` cells to the left of the middle of its lane; it keeps that
 * place across the lane as it walks.
 */
export function spawnEnemy(
  state: GameState, world: World, kind: string, gateId: string, offset = 0, mods?: readonly ActiveMod[],
): UnitState {
  const def = world.content.units[kind];
  const lane = laneFor(world, gateId, kind);
  if (!def || !def.behaviour || !lane) throw new Error(`cannot spawn ${kind} at ${gateId}`);
  const at = pointAt(lane.track, 0), left = leftAt(lane.track, 0);
  // A gate narrower than that: the enemy comes through its middle.
  if (isBlocked(world.grid, Math.floor(at.x + left.x * offset), Math.floor(at.y + left.y * offset))) offset = 0; // eslint-disable-line no-param-reassign
  const stats = unitStats(state, world, def, def.attack, mods);
  // The land's own word on its enemies' health, applied last.
  const tough = world.land.enemyHp?.[kind];
  const maxHp = tough === undefined ? stats.maxHp : Math.round(stats.maxHp * tough);
  const unit: UnitState = {
    id: state.nextUnitId,
    kind,
    side: def.side,
    x: at.x + left.x * offset,
    y: at.y + left.y * offset,
    hp: maxHp,
    maxHp,
    speed: stats.speed,
    damage: stats.damage,
    cooldown: 0,
    attacking: false,
    effects: [],
    enemy: {
      ...(def.behaviour === 'flyer' ? { raid: { bitten: 0, age: 0 } } : {}),
      lane: gateId,
      progress: 0,
      offset,
      mode: 'lane',
      targetSpot: null,
      targetUnit: null,
      provokedBy: null,
      givenUp: [],
      stuckBest: NOT_MEASURED,
      stuckTicks: 0,
      stuckRetried: false,
    },
    soldier: null,
  };
  state.nextUnitId += 1;
  state.units.push(unit);
  emit(state, { type: 'unitSpawned', unitId: unit.id, kind, gateId });
  return unit;
}

/** Whether a unit flies: no blade, no stone and nothing on the ground reaches it; only what shoots does. */
export const airborne = (world: World, u: UnitState): boolean => world.content.units[u.kind].behaviour === 'flyer';

/**
 * Takes off the field those that fly and have had their raid. They are not the fallen: no kill, no
 * death, nothing for the modifiers; `unitLeft` tells the view.
 */
export function depart(state: GameState): void {
  if (!state.units.some((u) => u.enemy?.raid?.leaving)) return;
  for (const u of state.units) {
    if (u.enemy?.raid?.leaving && u.hp > 0) emit(state, { type: 'unitLeft', unitId: u.id, kind: u.kind, x: u.x, y: u.y });
  }
  state.units = state.units.filter((u) => !(u.enemy?.raid?.leaving && u.hp > 0));
}

export function unitById(state: GameState, id: number): UnitState | undefined {
  return state.units.find((u) => u.id === id);
}

/** How far a unit's edge is from a point, or from the nearest point of a block of cells. */
export function gapTo(world: World, from: Vec | Rect, u: UnitState): number {
  return ('w' in from ? distToRect(u, from) : dist(from, u)) - world.content.units[u.kind].radius;
}

/**
 * How far an enemy has left to the castle (the owner, 2026-10-09: «чтобы армия и башни всегда старались
 * атаковать того кто ближе всего к замку»). On a land of the march it is the road it has left — a road
 * that winds passes near the castle long before it comes to it; anywhere else, and for one that
 * keeps to no lane, the straight distance to the castle's walls.
 */
export function castleDistance(world: World, u: UnitState): number {
  if (world.land.march && u.enemy) {
    const lane = laneFor(world, u.enemy.lane, u.kind);
    if (lane) return lane.track.length - u.enemy.progress;
  }
  return distToRect(u, world.land.castle);
}

/**
 * The living enemies nearest to a point or to a block of cells, the nearest first: those whose edge
 * is within `range`, as many as `count` (one when omitted). Of two equally near, the one that came
 * to the field earlier. `minRange` leaves out those whose centre is nearer than that to the point, or
 * to the middle of the block. `air` says what is done with those that fly: `skip` (when omitted) leaves
 * them out, as a blade and a stone must; `first` puts every one of them before everybody on the ground,
 * as an archer must — nobody else will bring them down; `any` takes them as it takes the others.
 * `prefer` names those who come before the rest, after what flies under `first`.
 * `by: 'castle'` puts them in the order of what they have left to the castle (`castleDistance`), the
 * one nearest to it first, instead of the order of how near they are to the point: who is within
 * range is settled as before, and so are the classes of `air` and `prefer`.
 */
export function nearestEnemies(
  state: GameState, world: World, from: Vec | Rect, opts: { range: number; minRange?: number; count?: number; air?: 'skip' | 'first' | 'any'; prefer?: (u: UnitState) => boolean; by?: 'castle' },
): UnitState[] {
  const count = opts.count ?? 1, minRange = opts.minRange ?? 0, air = opts.air ?? 'skip';
  const middle: Vec = 'w' in from ? { x: from.x + from.w / 2, y: from.y + from.h / 2 } : from;
  const found: UnitState[] = [], gaps: number[] = [];
  for (const u of state.units) {
    if (u.side !== 'enemy' || u.hp <= 0) continue;
    const flies = air !== 'any' && airborne(world, u);
    if (flies && air === 'skip') continue;
    // One that flies counts as nearer than anybody on the ground by more than any field is wide.
    const g = gapTo(world, from, u);
    if (g > opts.range || (minRange > 0 && dist(middle, u) < minRange)) continue;
    const rank = opts.by === 'castle' ? castleDistance(world, u) : g, key = flies ? rank - 2 * CLASS : opts.prefer?.(u) ? rank - CLASS : rank;
    let i = found.length;
    while (i > 0 && gaps[i - 1] > key) i -= 1;
    if (i >= count) continue;
    found.splice(i, 0, u);
    gaps.splice(i, 0, key);
    if (found.length > count) { found.pop(); gaps.pop(); }
  }
  return found;
}
const CLASS = 1e6;

/** A unit thrown back cannot choose, walk or strike until it has landed; nor can a stunned one until it comes to. */
export const isStunned = (u: UnitState): boolean => u.effects.some((e) => e.kind === 'knockback' || e.kind === 'stun');

/**
 * A unit's speed now, in cells per second: its own — or that of its dash while it dashes — and of
 * that the share a slow-down leaves.
 */
export function speedOf(u: UnitState): number {
  if (u.effects.length === 0) return u.speed;
  let speed = u.speed, slowed: number | null = null;
  for (const e of u.effects) {
    if (e.kind === 'slow') slowed = e.mul;
    else if (e.kind === 'charge') speed = e.speed;
    // A sheep walks slower on top of whatever else slows it.
    else if (e.kind === 'sheep') speed *= e.mul;
  }
  return slowed === null ? speed : speed * slowed;
}

/** A unit turned into a sheep does not strike. */
export const isSheep = (u: UnitState): boolean => u.effects.some((e) => e.kind === 'sheep');

/**
 * Gives health back to a living unit, never above its full health. Returns what it gained: zero for
 * one that is whole, fallen or not there.
 */
export function healUnit(state: GameState, unitId: number, amount: number, source: DamageSource): number {
  const u = unitById(state, unitId);
  if (!u || u.hp <= 0 || !(amount > 0)) return 0;
  const gained = Math.min(amount, u.maxHp - u.hp);
  if (!(gained > 0)) return 0;
  u.hp += gained;
  emit(state, { type: 'unitHealed', unitId: u.id, amount: gained, source });
  return gained;
}

/** A unit in a rush cannot be hurt and passes through other units. */
export const isRushing = (u: UnitState): boolean => u.effects.some((e) => e.kind === 'rush');

/**
 * Takes health off a unit, after its armour and after the modifiers had their say. A unit at zero
 * stays on the field until the end of the step, when the fallen are removed. A unit in a rush
 * cannot be hurt. Returns the health taken: zero when the blow came to nothing.
 */
export function damageUnit(
  state: GameState, world: World, unitId: number, amount: number, damageType: DamageType, source: DamageSource, mods?: readonly ActiveMod[],
): number {
  const u = unitById(state, unitId);
  if (!u || u.hp <= 0 || !(amount > 0)) return 0;
  if (isRushing(u)) return 0;
  const armor = world.content.units[u.kind].armor;
  // A blessed striker's normal damage takes heavy armour for light, or goes through it by the share
  // the content gives the blessing. Asked only where it could matter.
  const blessed = damageType === 'normal' && armor === 'heavy' && source.unitId !== undefined && source.via !== 'effect'
    && unitById(state, source.unitId)?.effects.some((e) => e.kind === 'blessed') === true;
  const table = world.content.combat.damageTable[damageType];
  // One covered in tar takes more from the shots of buildings — the castle's among them — and from nothing else.
  const tarred = source.spotId !== undefined && source.via === 'attack' ? u.effects.find((e) => e.kind === 'tarred') : undefined;
  const through = amount * (blessed ? world.content.combat.blessedHeavy ?? table.light : table[armor]) * (tarred?.kind === 'tarred' ? 1 + tarred.pct / 100 : 1);
  const taken = interceptUnitDamage(state, world, { unit: u, amount: through, damageType, source }, mods);
  if (taken === 0) return 0;
  u.hp = taken === u.hp ? 0 : u.hp - taken;
  if (taken > 0) emit(state, { type: 'unitHit', unitId: u.id, amount: taken, source });
  if (taken > 0 && u.side === 'ally' && restsMatter(world.content)) u.struckTick = state.tick;
  if (u.hp > 0) return taken;
  u.felledBy = source;
  if (u.id === KING_ID) state.king.felledBy = source;
  emit(state, { type: 'unitDied', unitId: u.id, kind: u.kind, x: u.x, y: u.y, source });
  return taken;
}

/** Whether any mending of the content waits for a man to be left alone: only then is the step of a blow kept. */
const RESTS = new WeakMap<object, boolean>();
function restsMatter(content: World['content']): boolean {
  let known = RESTS.get(content);
  if (known === undefined) {
    known = Object.values(content.units).some((d) => d.attack.heal?.restSec !== undefined);
    RESTS.set(content, known);
  }
  return known;
}

/** Removes the fallen. */
export function removeDead(state: GameState): void {
  if (state.units.some((u) => u.hp <= 0)) state.units = state.units.filter((u) => u.hp > 0);
}
