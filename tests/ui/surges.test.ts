import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { TICKS_PER_SECOND, applyCommand, createGame, createWorld, scout } from '../../src/sim';
import { SURGE_GAP_SEC, comingSurges, surgeStatus, nightSummary, groupSpawns } from '../../src/ui/hud/surges';

/** The game had levels once; these tests walked them. It has one now: the game's data as it is written. */
const DIFFICULTIES = ['the game'] as const;
const contentFor = (_level: string): typeof CONTENT => CONTENT;

const T = TICKS_PER_SECOND;
const at = (sec: number, gateId: string, enemy = 'marauder') => ({ atTick: Math.round(sec * T), gateId, enemy });

describe('the surges of a night', () => {
  it('are the enemies that come with less than five seconds between one and the next', () => {
    const surges = groupSpawns([at(0, 'west'), at(0.45, 'west'), at(4, 'west', 'hound'), at(9, 'east'), at(9.4, 'east'), at(30, 'west')]);
    expect(surges.map((s) => [s.atTick / T, s.endTick / T, s.total])).toEqual([[0, 4, 3], [9, 9.4, 2], [30, 30, 1]]);
    expect(surges[0].gates).toEqual([{ gateId: 'west', total: 3, enemies: [{ enemy: 'marauder', count: 2 }, { enemy: 'hound', count: 1 }] }]);
  });

  it('begin anew exactly at a pause of five seconds, measured from the last enemy before it', () => {
    expect(groupSpawns([at(0, 'a'), at(SURGE_GAP_SEC - 0.1, 'a')]).length).toBe(1);
    expect(groupSpawns([at(0, 'a'), at(SURGE_GAP_SEC, 'a')]).length).toBe(2);
    // A long pack is one surge however long it takes, while no pause in it is long enough.
    expect(groupSpawns([at(0, 'a'), at(4, 'a'), at(8, 'a'), at(12, 'a')]).length).toBe(1);
    expect(groupSpawns([])).toEqual([]);
  });

  it('take several gates at once into one surge, and are found whatever the order of the list', () => {
    const surges = groupSpawns([at(20, 'east'), at(0, 'west'), at(1, 'east', 'hound'), at(0.45, 'west')]);
    expect(surges.length).toBe(2);
    expect(surges[0].gates.map((g) => [g.gateId, g.total])).toEqual([['west', 2], ['east', 1]]);
    expect(surges[1].gates.map((g) => g.gateId)).toEqual(['east']);
  });
});

describe('where the night stands among its surges', () => {
  const all = groupSpawns([at(0, 'west'), at(20, 'east'), at(50, 'west')]);

  it('speaks of the next surge, how long till it comes and how much of the wait has passed', () => {
    expect(surgeStatus(all, 5 * T)).toMatchObject({ n: 2, of: 3, inTicks: 15 * T, progress: 0.25, next: all[1] });
    expect(surgeStatus(all, 35 * T)).toMatchObject({ n: 3, of: 3, inTicks: 15 * T, progress: 0.5 });
  });

  it('speaks of the last surge once it has come, and of none on a night without any', () => {
    expect(surgeStatus(all, 50 * T)).toEqual({ n: 3, of: 3, inTicks: null, progress: 1, next: null });
    expect(surgeStatus([], 10)).toBeNull();
  });

  it('counts the first surge down when the night begins before it', () => {
    const late = groupSpawns([at(4, 'west'), at(30, 'west')]);
    expect(surgeStatus(late, 0)).toMatchObject({ n: 1, of: 2, inTicks: 4 * T, progress: 0 });
  });

  it('sums the night up gate by gate: the land\'s order of gates, each kind counted over all surges, kinds as they first appear', () => {
    const night = groupSpawns([at(0, 'west'), at(0.4, 'west'), at(1, 'west', 'hound'), at(10, 'east', 'hound'), at(20, 'west', 'hound'), at(20.4, 'west'), at(30, 'east')]);
    expect(nightSummary(night, ['east', 'north', 'west'])).toEqual([
      { gateId: 'east', total: 2, enemies: [{ enemy: 'hound', count: 1 }, { enemy: 'marauder', count: 1 }] },
      { gateId: 'west', total: 5, enemies: [{ enemy: 'marauder', count: 3 }, { enemy: 'hound', count: 2 }] },
    ]);
    expect(nightSummary([], ['east'])).toEqual([]);
  });
});

describe('the surges of the game\'s own nights', () => {
  it('hold every enemy the scouts count, on every night of every land and level', () => {
    for (const level of DIFFICULTIES) {
      for (const landId of Object.keys(CONTENT.lands)) {
        const world = createWorld(contentFor(level), landId);
        for (let night = 1; night <= CONTENT.economy.nights; night += 1) {
          const state = createGame(world, { seed: 5 });
          state.day = night;
          const surges = comingSurges(state, world);
          const counted = scout(state, world).reduce((n, r) => n + r.count, 0);
          expect(surges.reduce((n, s) => n + s.total, 0), `${landId} ${level} night ${night}`).toBe(counted);
          expect(surges.length, `${landId} ${level} night ${night}`).toBeGreaterThan(0);
          for (const s of surges) expect(s.gates.reduce((n, g) => n + g.total, 0)).toBe(s.total);
        }
      }
    }
  });

  it('are the same by day and in the night itself, and each comes at the moment its first enemy does', () => {
    const world = createWorld(CONTENT, 'greenford');
    const state = createGame(world, { seed: 5 });
    state.day = 4;
    const byDay = comingSurges(state, world);
    expect(applyCommand(state, world, { type: 'startNight' }).ok).toBe(true);
    expect(comingSurges(state, world)).toEqual(byDay);
    for (const s of byDay) expect(state.spawns.some((sp) => sp.atTick === s.atTick)).toBe(true);
    expect(byDay.reduce((n, s) => n + s.total, 0)).toBe(state.spawns.length);
  });
});
