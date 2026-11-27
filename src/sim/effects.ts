import type { UnitAttackDef } from './defs';
import type { Frame } from './frame';
import type { ActiveMod } from './mods/active';
import { nudge } from './movement';
import { blowHold } from './rules';
import { KING_ID, emit, type DotEffect, type GameState, type SlowEffect, type UnitState } from './state';
import { damageUnit } from './units';
import type { World } from './world';

/**
 * Puts a slow-down on a unit. A unit has one: a stronger one (a smaller share) takes the place of both
 * the share and the time left; an equal one lengthens the time to the longer of the two; a weaker one
 * does nothing. The one the unit already has is changed in place.
 */
export function addEffect(unit: UnitState, effect: SlowEffect | DotEffect): void {
  if (effect.kind !== 'slow') {
    // One burning and one poison at the most: the stronger takes the place of the weaker, with its
    // source; an equal one is renewed in place.
    for (const have of unit.effects) {
      if (have.kind !== effect.kind) continue;
      if (effect.dps > have.dps) { have.dps = effect.dps; have.damageType = effect.damageType; have.source = effect.source; have.ticksLeft = effect.ticksLeft; }
      else if (effect.dps === have.dps && effect.ticksLeft > have.ticksLeft) have.ticksLeft = effect.ticksLeft;
      return;
    }
    unit.effects.push({ ...effect });
    return;
  }
  for (const have of unit.effects) {
    if (have.kind !== 'slow') continue;
    if (effect.mul < have.mul) { have.mul = effect.mul; have.ticksLeft = effect.ticksLeft; }
    else if (effect.mul === have.mul && effect.ticksLeft > have.ticksLeft) have.ticksLeft = effect.ticksLeft;
    return;
  }
  unit.effects.push({ kind: 'slow', ticksLeft: effect.ticksLeft, mul: effect.mul });
}

/** Covers a unit in tar: the greater share takes the place of the lesser and of its time; an equal one lengthens the time. */
export function tar(unit: UnitState, ticksLeft: number, pct: number): void {
  for (const have of unit.effects) {
    if (have.kind !== 'tarred') continue;
    if (pct > have.pct) { have.pct = pct; have.ticksLeft = ticksLeft; }
    else if (pct === have.pct && ticksLeft > have.ticksLeft) have.ticksLeft = ticksLeft;
    return;
  }
  unit.effects.push({ kind: 'tarred', ticksLeft, pct });
}

/**
 * Turns an enemy in light armour into a sheep for so many steps. Returns false, and does nothing, for
 * anyone else, for the fallen and for one that is a sheep already.
 */
export function sheepify(state: GameState, world: World, unit: UnitState, steps: number, mul: number): boolean {
  if (!canBeSheep(world, unit) || steps <= 0) return false;
  unit.effects.push({ kind: 'sheep', ticksLeft: steps, mul });
  unit.attacking = false;
  emit(state, { type: 'unitSheeped', unitId: unit.id, ticks: steps });
  return true;
}

/** Whom a shot may turn into a sheep: a living enemy in light armour that is not one already. */
export function canBeSheep(world: World, unit: UnitState): boolean {
  return unit.side === 'enemy' && unit.hp > 0 && world.content.units[unit.kind].armor === 'light' && world.content.units[unit.kind].behaviour !== 'flyer' && !unit.effects.some((e) => e.kind === 'sheep');
}

/** A blessing stays this many steps on one who has left it. */
const BLESSED_LINGER = 10;

/**
 * One step of the blessings: every living soldier of the player's, and the king, within the blessing
 * of a living unit whose weapon blesses is `blessed` anew — the blades alone where the blessing says so. Worked out on every step of the night from
 * where everybody stands; nothing is done on a field where nobody blesses.
 */
export function bless(state: GameState, world: World): void {
  const { units } = world.content;
  for (const c of state.units) {
    const blessing = c.hp > 0 && c.side === 'ally' ? units[c.kind].attack.bless : undefined;
    if (blessing === undefined) continue;
    const { range } = blessing;
    for (const u of state.units) {
      if (u.side !== 'ally' || u.hp <= 0) continue;
      const attack = units[u.kind].attack;
      if (attack.bless !== undefined || attack.heal !== undefined) continue;
      if (blessing.only === 'blades' && (u.id === KING_ID || u.soldier === null || attack.projectileSpeed !== undefined)) continue;
      if (Math.hypot(u.x - c.x, u.y - c.y) > range) continue;
      const have = u.effects.find((e) => e.kind === 'blessed');
      if (have) have.ticksLeft = BLESSED_LINGER;
      else u.effects.push({ kind: 'blessed', ticksLeft: BLESSED_LINGER });
    }
  }
}

/** Stuns a unit for so many steps; one already stunned for longer stays so. */
export function stun(unit: UnitState, steps: number): void {
  if (steps <= 0) return;
  for (const have of unit.effects) {
    if (have.kind !== 'stun') continue;
    if (steps > have.ticksLeft) have.ticksLeft = steps;
    return;
  }
  unit.effects.push({ kind: 'stun', ticksLeft: steps });
}

/**
 * What a blade's blow that has landed does to its target besides the damage: slows it and, when the
 * weapon draws, turns it on the striker. Called right after the blow took health off a target that
 * is still alive; a blow that came to nothing holds nothing.
 */
export function holdStruck(
  state: GameState, world: World, attacker: UnitState, attack: UnitAttackDef, target: UnitState, mods?: readonly ActiveMod[],
): void {
  if (target.hp <= 0) return;
  const hold = blowHold(state, world, attacker, attack, target, mods);
  if (!hold) return;
  addEffect(target, { kind: 'slow', ticksLeft: hold.ticks, mul: hold.mul });
  if (hold.draws && target.enemy) target.enemy.provokedBy = attacker.id;
}

/** One step of everything that acts on units for a while; what has run out is removed. */
export function applyEffects(state: GameState, world: World, frame: Frame): void {
  for (const u of state.units) {
    if (u.effects.length === 0) continue;
    for (const e of u.effects) {
      if (e.kind === 'knockback') nudge(world, frame, u, e.dx, e.dy);
      e.ticksLeft -= 1;
      // The sheep is itself again.
      if (e.kind === 'sheep' && e.ticksLeft <= 0 && u.hp > 0) emit(state, { type: 'unitRestored', unitId: u.id });
    }
    u.effects = u.effects.filter((e) => e.ticksLeft > 0);
  }
}

/** Steps between two bites of a burning or a poison: twice a second. */
const BITE_EVERY = 15;

/**
 * The bite of every burning and every poison: half its damage a second, on the steps the whole night
 * shares (`tick % 15 === 0`), so that renewing an effect every step does not shift it.
 */
export function smoulder(state: GameState, world: World, mods?: readonly ActiveMod[]): void {
  if (state.tick % BITE_EVERY !== 0) return;
  for (const u of state.units) {
    if (u.hp <= 0 || u.effects.length === 0) continue;
    for (const e of u.effects) {
      if (e.kind !== 'burn' && e.kind !== 'poison') continue;
      damageUnit(state, world, u.id, (e.dps * BITE_EVERY) / 30, e.damageType, e.source, mods);
      if (u.hp <= 0) break;
    }
  }
}
