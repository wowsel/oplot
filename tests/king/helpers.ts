import { expect } from 'vitest';
import { CONTENT } from '../fixture';
import {
  applyCommand, createGame, createWorld, drainEvents, kingOf, pointAt, spawnEnemy, step,
  type Command, type Content, type GameEvent, type GameState, type Reject, type UnitState, type World,
} from '../../src/sim';

export const WORLD = createWorld(CONTENT, 'greenford');

/** A battle on the first land with plenty of gold. */
export function battle(world: World = WORLD, seed = 42): GameState {
  const s = createGame(world, { seed });
  s.gold = 999;
  return s;
}

export const king = (state: GameState): UnitState => kingOf(state)!;

export function order(state: GameState, cmd: Command, world: World = WORLD): void {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: true });
}

export function refused(state: GameState, cmd: Command, reason: Reject, world: World = WORLD): void {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: false, reason });
}

/** Steps for the given number of seconds, or until the battle is over. Returns the events of that time. */
export function run(state: GameState, seconds: number, world: World = WORLD): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && (state.phase === 'day' || state.phase === 'night'); i += 1) {
    step(state, world);
    events.push(...drainEvents(state));
  }
  return events;
}

/** Starts a night to which nobody comes by the schedule, and which does not end by itself. */
export function emptyNight(state: GameState, world: World = WORLD): void {
  order(state, { type: 'startNight' }, world);
  state.spawns = [{ atTick: 1_000_000, gateId: world.land.gates[0].id, enemy: 'marauder' }];
  state.events = [];
}

/** Puts the king somewhere. */
export function put(state: GameState, x: number, y: number): UnitState {
  const u = king(state);
  u.x = x;
  u.y = y;
  return u;
}

/** An enemy standing in the middle of its lane, `progress` cells from its gate. */
export function foe(state: GameState, kind: string, gateId: string, progress: number, world: World = WORLD): UnitState {
  const u = spawnEnemy(state, world, kind, gateId);
  const at = pointAt(world.lanes.get(gateId)!.track, progress);
  u.x = at.x;
  u.y = at.y;
  u.enemy!.progress = progress;
  u.enemy!.offset = 0;
  return u;
}

export const withMods = (mods: Content['mods']): Content => ({ ...CONTENT, mods });
