import { expect } from 'vitest';
import { CONTENT } from './fixture';
import { applyCommand, createGame, createWorld, endNight, type Command, type DamageSource, type GameState, type Reject } from '../src/sim';

/** The first land, as every test sees it. */
export const WORLD = createWorld(CONTENT, 'greenford');

/** A source for damage dealt by a test rather than by anything in the game. */
export const HIT: DamageSource = { via: 'effect' };

/** A fresh battle on the first land. `gold` overrides the starting gold. */
export function newGame(gold?: number): GameState {
  const state = createGame(WORLD, { seed: 42 });
  if (gold !== undefined) state.gold = gold;
  return state;
}

export function accept(state: GameState, cmd: Command): void {
  expect(applyCommand(state, WORLD, cmd)).toEqual({ ok: true });
}

/** Asserts the command is refused for `reason` and that nothing in the state changed. */
export function refuse(state: GameState, cmd: Command, reason: Reject): void {
  const before = structuredClone(state);
  expect(applyCommand(state, WORLD, cmd)).toEqual({ ok: false, reason });
  expect(state).toEqual(before);
}

/** Runs a night in which nothing happens. */
export function quietNight(state: GameState): void {
  accept(state, { type: 'startNight' });
  endNight(state, WORLD);
}
