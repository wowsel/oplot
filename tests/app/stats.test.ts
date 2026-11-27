import { describe, expect, it } from 'vitest';
import { StatsCounter, readStats } from '../../src/app/stats';
import { CONTENT } from '../../src/content';
import { CASTLE_SPOT, createGame, createWorld, maxHp, type GameEvent } from '../../src/sim';

const world = createWorld(CONTENT, 'greenford');
const died = (kind: string): GameEvent => ({ type: 'unitDied', unitId: 1, kind, x: 1, y: 1, source: { via: 'attack' } });

describe('what a battle is summed up by', () => {
  it('counts the enemies slain, the gold, the buildings, the falls of the king', () => {
    const c = new StatsCounter();
    c.onEvents([
      died('marauder'), died('hound'), died('spearman'),
      { type: 'income', spotId: 'F1', amount: 4 }, { type: 'income', spotId: 'F2', amount: 6 },
      { type: 'built', spotId: 'T1' }, { type: 'built', spotId: 'T2' }, { type: 'upgraded', spotId: 'T1', level: 2 },
      { type: 'kingFell', source: { via: 'attack' } },
    ], world);
    expect(c.stats).toMatchObject({ slain: 2, gold: 10, built: 2, upgraded: 1, kingFalls: 1, hardest: null });
  });

  it('remembers the night the castle came closest to falling', () => {
    const state = createGame(world, { seed: 1 });
    const castle = state.buildings[CASTLE_SPOT];
    const full = maxHp(state, world, castle);
    const c = new StatsCounter();
    state.phase = 'night';
    state.day = 1;
    castle.hp = full * 0.8;
    c.onStep(state, world);
    castle.hp = full * 0.6;
    c.onStep(state, world);
    castle.hp = full;
    c.onStep(state, world);
    c.onEvents([{ type: 'nightEnded', day: 1, score: 5, held: 5, kingFalls: 0, fallPenalty: 0, buildingsLost: 0, buildingPenalty: 0 }], world);
    expect(c.stats.hardest).toEqual({ night: 1, castleLeft: 0.6 });
    state.day = 2;
    castle.hp = full * 0.9;
    c.onStep(state, world);
    c.onEvents([{ type: 'nightEnded', day: 2, score: 5, held: 5, kingFalls: 0, fallPenalty: 0, buildingsLost: 0, buildingPenalty: 0 }], world);
    expect(c.stats.hardest).toEqual({ night: 1, castleLeft: 0.6 });
    state.day = 3;
    castle.hp = full * 0.3;
    c.onStep(state, world);
    // A lost battle: its last night was the hardest.
    castle.hp = 0;
    c.onStep(state, world);
    c.onEvents([{ type: 'battleEnded', result: 'lost' }], world);
    expect(c.stats.hardest).toEqual({ night: 3, castleLeft: 0 });
  });

  it('does not count the steps of a day', () => {
    const state = createGame(world, { seed: 1 });
    state.buildings[CASTLE_SPOT].hp = 1;
    const c = new StatsCounter();
    c.onStep(state, world);
    c.onEvents([{ type: 'nightEnded', day: 1, score: 1, held: 1, kingFalls: 0, fallPenalty: 0, buildingsLost: 0, buildingPenalty: 0 }], world);
    expect(c.stats.hardest).toBeNull();
  });

  it('is read back from a save, and anything odd in it is left out', () => {
    const c = new StatsCounter();
    c.onEvents([died('marauder'), { type: 'income', spotId: 'F1', amount: 3 }], world);
    const back = readStats(JSON.parse(JSON.stringify(c.stats)));
    expect(back).toEqual(c.stats);
    expect(readStats({ slain: -4, gold: 'lots', hardest: { night: 2, castleLeft: 7 } })).toEqual({
      version: 1, slain: 0, gold: 0, built: 0, upgraded: 0, kingFalls: 0, hardest: null,
    });
    expect(readStats(undefined).slain).toBe(0);
    expect(new StatsCounter(back!).stats.slain).toBe(1);
  });

  it('keeps what each night\'s score was made of, by night, through a save', () => {
    const c = new StatsCounter();
    c.onEvents([{ type: 'nightEnded', day: 2, score: 170, held: 420, kingFalls: 2, fallPenalty: 200, buildingsLost: 1, buildingPenalty: 50 }], world);
    // The first night was not seen to its end by this counter.
    expect(c.stats.nights).toEqual([null, { score: 170, held: 420, kingFalls: 2, fallPenalty: 200, buildingsLost: 1, buildingPenalty: 50 }]);
    expect(readStats(JSON.parse(JSON.stringify(c.stats))).nights).toEqual(c.stats.nights);
    expect(readStats({ nights: 'none' }).nights).toBeUndefined();
    expect(readStats({ nights: [7, { score: -1, held: 'x' }] }).nights)
      .toEqual([null, { score: 0, held: 0, kingFalls: 0, fallPenalty: 0, buildingsLost: 0, buildingPenalty: 0 }]);
  });
});

describe('where a night was lost', () => {
  it('counts who came through which gate, and keeps the first building to fall — not the castle, and not a later one', () => {
    const c = new StatsCounter();
    const src = { via: 'attack' } as const;
    c.onEvents([
      { type: 'nightStarted', day: 3 },
      { type: 'unitSpawned', unitId: 1, kind: 'marauder', gateId: 'west' },
      { type: 'unitSpawned', unitId: 2, kind: 'marauder', gateId: 'east' },
      { type: 'unitSpawned', unitId: 3, kind: 'hound', gateId: 'east' },
      { type: 'buildingDestroyed', spotId: CASTLE_SPOT, source: src },
      { type: 'buildingDestroyed', spotId: 'F1', source: src },
      { type: 'buildingDestroyed', spotId: 'T1', source: src },
    ], world);
    expect(c.lastNight).toEqual({ night: 3, byGate: { west: 1, east: 2 }, firstLost: 'F1' });
    // A new night begins the count anew.
    c.onEvents([{ type: 'nightStarted', day: 4 }], world);
    expect(c.lastNight).toEqual({ night: 4, byGate: {}, firstLost: null });
  });

  it('is not a part of what is kept with a save', () => {
    const c = new StatsCounter();
    c.onEvents([{ type: 'nightStarted', day: 1 }, { type: 'unitSpawned', unitId: 1, kind: 'marauder', gateId: 'west' }], world);
    expect(Object.keys(c.stats)).not.toContain('lastNight');
  });
});

describe('the mark of the battle with the lessons', () => {
  it('is read back from a save, and is absent where it was not set', () => {
    expect(readStats({ lessons: true }).lessons).toBe(true);
    expect(readStats({ lessons: 'yes' }).lessons).toBeUndefined();
    expect(readStats({}).lessons).toBeUndefined();
    expect(readStats({ lessons: true, lessonsOver: true }).lessonsOver).toBe(true);
    expect(readStats({ lessonsOver: 1 }).lessonsOver).toBeUndefined();
  });
});
