/**
 * What a modifier's handler may do to the battle, besides starting a timer (`addTimer`). A handler
 * names itself by `ctx.modId` and asks the rules through `ctx.mods`.
 *
 * Units come to the field only before the step chooses its targets (from a timer or `onStep`) or after
 * the blows (from `onUnitDied`) — never from a `before…` hook nor from `liveDamage`: those are called
 * in loops over the units.
 */
import { CASTLE_SPOT, type Vec } from '../defs';
import { reinforce } from '../squads';
import { emit, type UnitState } from '../state';
import { ticks } from '../time';
import type { ModCtx } from './types';

/** Gold for the player, with an `income` event that names the modifier. Does nothing unless the amount is a whole number of at least 1. */
export function giveGold(ctx: ModCtx, amount: number, spotId: string = CASTLE_SPOT): void {
  if (!Number.isInteger(amount) || amount < 1) return;
  ctx.state.gold += amount;
  emit(ctx.state, { type: 'income', spotId, amount, modId: ctx.modId });
}

/**
 * Gold taken from the player: an `income` event with the amount below zero, which names the modifier.
 * Never more than there is. Does nothing unless the amount is a whole number of at least 1.
 */
export function takeGold(ctx: ModCtx, amount: number, spotId: string = CASTLE_SPOT): void {
  if (!Number.isInteger(amount) || amount < 1) return;
  const taken = Math.min(amount, ctx.state.gold);
  if (taken < 1) return;
  ctx.state.gold -= taken;
  emit(ctx.state, { type: 'income', spotId, amount: -taken, modId: ctx.modId });
}

/**
 * Takes seconds off what is left of the wait for the king's ability, but never to below `atLeastSec`
 * seconds. A wait that is already no longer than that floor is left alone.
 */
export function shortenAbility(ctx: ModCtx, seconds: number, atLeastSec = 0): void {
  const k = ctx.state.king;
  const floor = Math.max(0, ticks(atLeastSec));
  if (!(seconds > 0) || k.abilityCooldown <= floor) return;
  k.abilityCooldown = Math.max(floor, k.abilityCooldown - ticks(seconds));
}

/**
 * Brings a fallen soldier of a barracks back: beside the barracks, in full health, with the numbers
 * the squad has now and the id it always had. Null when the barracks does not stand, there is no such
 * squad or slot, or the soldier is on the field — its body with no health counts, so that a return
 * asked for in the very step of the fall gives null: it is done by a timer. Only by night.
 */
export function reviveSoldier(ctx: ModCtx, spotId: string, slot: number): UnitState | null {
  const { state, world } = ctx;
  if (state.phase !== 'night') throw new Error(`reviveSoldier called during ${state.phase}`);
  const u = reinforce(state, world, spotId, slot, ctx.mods);
  if (u) emit(state, { type: 'soldierReturned', unitId: u.id, spotId, slot, x: u.x, y: u.y });
  return u;
}

/** Tells the view that the modifier has done its thing, and where. */
export function triggered(ctx: ModCtx, at?: Vec): void {
  emit(ctx.state, at ? { type: 'modTriggered', modId: ctx.modId, x: at.x, y: at.y } : { type: 'modTriggered', modId: ctx.modId });
}
