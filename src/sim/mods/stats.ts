import type { GameState } from '../state';
import type { World } from '../world';
import { activeMods, applies, byLevel, inForce, type ActiveMod } from './active';
import type { StatKey, Subject } from './types';

/**
 * The value of a number after every modifier in the list had its say: additions, then
 * multiplications, then floors, then ceilings. `subject` is what the number belongs to, or null for
 * numbers of the battle as a whole.
 */
export function statIn(mods: readonly ActiveMod[], key: StatKey, base: number, subject: Subject = null): number {
  let add = 0, mul = 1, floor = -Infinity, ceiling = Infinity;
  for (const m of inForce(mods)) {
    for (const rule of m.def.stats ?? []) {
      if (rule.stat !== key || !applies(rule.only, m, subject)) continue;
      const v = byLevel<number>(rule.value, m, subject);
      if (rule.op === 'add') add += v;
      else if (rule.op === 'mul') mul *= v;
      else if (rule.op === 'atLeast') floor = Math.max(floor, v);
      else ceiling = Math.min(ceiling, v);
    }
  }
  return Math.min(Math.max((base + add) * mul, floor), ceiling);
}

/** `statIn` over the modifiers in force right now. */
export function stat(state: GameState, world: World, key: StatKey, base: number, subject: Subject = null): number {
  return statIn(activeMods(state, world), key, base, subject);
}
