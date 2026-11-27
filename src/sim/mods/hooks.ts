import { buildingsInOrder, variantOf } from '../buildings';
import type { GameState } from '../state';
import type { World } from '../world';
import { activeMods, ctxOf, inForce, type ActiveMod } from './active';
import type { BuildingHit, NightSchedule, UnitHit } from './types';

/**
 * Passes a hit on a building through every modifier that wants a say. Returns the health to take:
 * zero when the hit is cancelled, and one less than the building has when a modifier refuses to let
 * it fall.
 */
export function interceptBuildingDamage(
  state: GameState, world: World, hit: BuildingHit, mods: readonly ActiveMod[] = activeMods(state, world),
): number {
  let amount = hit.amount;
  for (const m of inForce(mods)) {
    if (!m.def.beforeBuildingDamage) continue;
    amount = m.def.beforeBuildingDamage(ctxOf(state, world, m, mods), { ...hit, amount });
    if (!(amount > 0)) return 0;
  }
  if (amount < hit.building.hp) return amount;
  // The hit is final and would bring the building down: the first modifier to object saves it.
  for (const m of inForce(mods)) {
    if (m.def.beforeBuildingDestroyed?.(ctxOf(state, world, m, mods), { ...hit, amount })) return hit.building.hp - 1;
  }
  return amount;
}

/**
 * Passes a hit on a unit through every modifier that wants a say. Returns the health to take: zero
 * when the hit is cancelled, all the unit has when it falls. When a modifier refuses to let the unit
 * fall and names the health to leave it with, the answer is the difference, which may be less than
 * zero: the unit ends up with more than it had.
 */
export function interceptUnitDamage(
  state: GameState, world: World, hit: UnitHit, mods: readonly ActiveMod[] = activeMods(state, world),
): number {
  const { unit } = hit;
  let amount = hit.amount;
  for (const m of inForce(mods)) {
    if (!m.def.beforeUnitDamage) continue;
    amount = m.def.beforeUnitDamage(ctxOf(state, world, m, mods), { ...hit, amount });
    if (!(amount > 0)) return 0;
  }
  if (amount < unit.hp) return amount;
  // The hit is final and would kill: the first modifier to object says how much health is left.
  for (const m of inForce(mods)) {
    const kept = m.def.beforeUnitDeath?.(ctxOf(state, world, m, mods), { ...hit, amount });
    if (typeof kept === 'number' && kept > 0) return unit.hp - Math.min(unit.maxHp, Math.max(1, kept));
  }
  return unit.hp;
}

/**
 * The night's schedule after every modifier's transformation. Variants of buildings go first, so
 * that what they add to the night is then seen by the perks and mutations. The variant of a building
 * has its say while the building is not a ruin — standing, or knocked down this very night: what
 * comes on a night does not change in the middle of it because a building fell.
 */
export function transformSchedule(state: GameState, world: World, schedule: NightSchedule): NightSchedule {
  const mods = activeMods(state, world);
  let out = schedule;
  for (const b of buildingsInOrder(state, world)) {
    const def = b.ruined ? undefined : variantOf(world, b)?.mod;
    if (def?.transformSchedule) out = def.transformSchedule({ state, world, owner: b, modId: def.id, mods }, out);
  }
  for (const m of mods) {
    if (m.owner === null && m.def.transformSchedule) out = m.def.transformSchedule(ctxOf(state, world, m, mods), out);
  }
  return out;
}
