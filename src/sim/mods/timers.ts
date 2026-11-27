import type { GameState } from '../state';
import type { World } from '../world';
import { activeMods, ctxOf, type ActiveMod } from './active';
import type { Json } from './types';

/**
 * Starts a countdown for a modifier. Timers live only within a night: the night is never saved, so
 * a timer never has to survive a save.
 */
export function addTimer(state: GameState, modId: string, ticks: number, data: Json = null): void {
  if (state.phase !== 'night') throw new Error(`addTimer called during ${state.phase}`);
  if (!Number.isInteger(ticks) || ticks < 1) throw new Error(`addTimer: bad number of ticks: ${ticks}`);
  state.timers.push({ modId, ticksLeft: ticks, data });
}

/** Moves every timer one step on and calls the modifiers whose timers ran out, in the order they were started. */
export function tickTimers(state: GameState, world: World, mods?: readonly ActiveMod[]): void {
  for (const t of state.timers) t.ticksLeft -= 1;
  const due = state.timers.filter((t) => t.ticksLeft <= 0);
  if (due.length === 0) return;
  state.timers = state.timers.filter((t) => t.ticksLeft > 0);
  const list = mods ?? activeMods(state, world);
  for (const t of due) {
    // Only the modifiers of the game's own list answer a timer: the variants of buildings start none.
    const perk = Object.hasOwn(world.content.mods, t.modId) ? world.content.mods[t.modId] : undefined;
    if (!perk?.onTimer) continue;
    const active = list.find((m) => m.owner === null && m.def === perk);
    perk.onTimer(active ? ctxOf(state, world, active, list) : { state, world, owner: null, modId: t.modId, mods: list }, t);
  }
}
