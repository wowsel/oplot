/**
 * What happens in a battle, told to the modifiers: a step of the night, the fallen of a step, the
 * morning, and every blow of the player's units. The order of the modifiers is that of their list
 * everywhere, and every walk passes over the variant of a building that has fallen.
 */
import type { GameState, UnitState } from '../state';
import type { World } from '../world';
import { activeMods, ctxOf, inForce, type ActiveMod } from './active';

/** Every step of the night, right after the timers and before the enemies arrive. */
export function runStep(state: GameState, world: World, mods: readonly ActiveMod[]): void {
  for (const m of inForce(mods)) m.def.onStep?.(ctxOf(state, world, m, mods));
}

/** More rounds of the fallen than any honest chain of handlers needs. */
const MAX_ROUNDS = 8;

/**
 * Tells every modifier of the units that fell on this step, once each, at one place of the step and
 * not from inside the blow: blows are dealt in loops over the units. The fallen are still on the
 * field, with no health; nobody is removed here. A handler that brings another unit down has it
 * told in the next round of the same step.
 */
export function announceDeaths(state: GameState, world: World, mods: readonly ActiveMod[]): void {
  let told: Set<number> | null = null;
  for (let round = 0; ; round += 1) {
    const fallen = state.units.filter((u) => u.hp <= 0 && !told?.has(u.id));
    if (fallen.length === 0) return;
    if (round >= MAX_ROUNDS) throw new Error(`the fallen of one step were told of in more than ${MAX_ROUNDS} rounds: a handler keeps killing`);
    told ??= new Set();
    for (const u of fallen) told.add(u.id);
    for (const u of fallen) {
      for (const m of inForce(mods)) m.def.onUnitDied?.(ctxOf(state, world, m, mods), u, u.felledBy ?? { via: 'effect' });
    }
  }
}

/**
 * The morning, told after the income is paid and before the buildings are mended: a building that fell
 * in the night still has no health. The phase is still the night's and the day is the night just
 * lived through. A handler may neither start a timer nor bring a unit to the field here.
 */
export function runMorningHooks(state: GameState, world: World): void {
  const mods = activeMods(state, world);
  const units = state.units.length;
  for (const m of inForce(mods)) m.def.onMorning?.(ctxOf(state, world, m, mods));
  if (state.timers.length > 0) throw new Error('a modifier started a timer in the morning');
  if (state.units.length > units) throw new Error('a modifier brought a unit to the field in the morning');
}

/**
 * The damage of one blow after every modifier's `liveDamage`, each given what the one before it
 * made of it. An answer that is not a number, or is below zero, is dropped.
 */
export function liveDamageIn(
  state: GameState, world: World, mods: readonly ActiveMod[], attacker: UnitState, target: UnitState, damage: number,
): number {
  let out = damage;
  for (const m of inForce(mods)) {
    if (!m.def.liveDamage) continue;
    const answer = m.def.liveDamage(ctxOf(state, world, m, mods), attacker, target, out);
    if (Number.isFinite(answer) && answer >= 0) out = answer;
  }
  return out;
}
