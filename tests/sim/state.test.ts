import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { CASTLE_SPOT, createGame, createWorld, drainEvents, emit, nightSeed } from '../../src/sim';

const world = createWorld(CONTENT, 'greenford');

describe('createGame', () => {
  it('starts on day 1 with the starting gold and a level 1 castle without a variant', () => {
    const s = createGame(world, { seed: 42 });
    expect(s).toMatchObject({ landId: 'greenford', day: 1, phase: 'day', gold: 12, nightScores: [], dayTicksLeft: null });
    expect(Object.keys(s.buildings)).toEqual([CASTLE_SPOT]);
    expect(s.buildings[CASTLE_SPOT]).toMatchObject({ kind: 'castle', level: 1, variantId: null, hp: 800, ruined: false });
  });

  it('seeds the generator from the battle seed and the day, and keeps the seed a 32-bit integer', () => {
    expect(createGame(world, { seed: 42 }).rng).toBe(nightSeed(42, 1));
    expect(createGame(world, { seed: 2 ** 32 + 5 }).seed).toBe(5);
  });
});

describe('events', () => {
  it('are returned once, in the order they were recorded', () => {
    const s = createGame(world, { seed: 42 });
    emit(s, { type: 'dayStarted', day: 1 });
    emit(s, { type: 'built', spotId: 'M1' });
    expect(drainEvents(s)).toEqual([{ type: 'dayStarted', day: 1 }, { type: 'built', spotId: 'M1' }]);
    expect(drainEvents(s)).toEqual([]);
  });
});
