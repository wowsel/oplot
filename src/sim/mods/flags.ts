import type { BuildingState, GameState } from '../state';
import type { World } from '../world';
import { activeMods, applies, byLevel, inForce, type ActiveMod } from './active';
import type { FlagKey, RecordSlots } from './types';

/** Whether any modifier in the list turns the switch on. */
export function flagIn(mods: readonly ActiveMod[], key: FlagKey): boolean {
  for (const m of inForce(mods)) if (m.def.flags?.includes(key)) return true;
  return false;
}

export function flag(state: GameState, world: World, key: FlagKey): boolean {
  return flagIn(activeMods(state, world), key);
}

/** The record in a slot: the usual one, unless a modifier puts another in its place. The last one wins. */
export function recordIn<K extends keyof RecordSlots>(
  mods: readonly ActiveMod[], slot: K, base: RecordSlots[K], subject: BuildingState | null = null,
): RecordSlots[K] {
  let out = base;
  for (const m of inForce(mods)) {
    for (const rule of m.def.records ?? []) {
      if (rule.slot === slot && applies(rule.only, m, subject)) out = byLevel(rule.value, m, subject) as RecordSlots[K];
    }
  }
  return out;
}

export function record<K extends keyof RecordSlots>(
  state: GameState, world: World, slot: K, base: RecordSlots[K], subject: BuildingState | null = null,
): RecordSlots[K] {
  return recordIn(activeMods(state, world), slot, base, subject);
}
