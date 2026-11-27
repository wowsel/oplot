import { describe, expect, it } from 'vitest';
import { TICKS_PER_SECOND, createGame, createWorld, spawnEnemy, step, type Content, type GameEvent, type LandDef } from '../../src/sim';
import { QUIET, battle, build, order, run } from './helpers';

/** Every building of the land at level 1: the most there can be in the enemies' way. */
const EVERYTHING = [
  'W1:wall', 'W2:wall', 'W3:wall', 'R1:goldmine', 'R2:quarry', 'M1:windmill', 'M2:granary',
  'T1:arrowtower', 'T2:catapult', 'T3:arrowtower', 'T4:catapult', 'BA1:bowmen', 'BA2:crossbowmen', 'BI1:spearmen', 'BI2:shieldbearers',
];

describe.each([['an empty land', [] as string[]], ['a land built over', EVERYTHING]])('every night on %s', (_name, spots) => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('night %i ends by itself within five minutes, and nobody gets stuck', (night) => {
    const s = battle(night);
    build(s, ...spots);
    order(s, { type: 'startNight' });
    const coming = s.spawns.length;
    const events: GameEvent[] = run(s, 300);
    expect(s.phase).toBe('lost');                         // nobody defends in this plan
    expect(events.filter((e) => e.type === 'unitSpawned').length).toBeLessThanOrEqual(coming);
    expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
  });
});

describe('an enemy that cannot get on', () => {
  // A lane that runs into a pocket of rock: the enemy can neither follow it nor reach the castle.
  const land: LandDef = {
    id: 'trap',
    width: 8,
    height: 3,
    cells: ['########', '...#....', '########'],
    castle: { x: 6, y: 1, w: 1, h: 1 },
    spots: [{ id: 'W', kind: 'wall', x: 5, y: 1 }],
    gates: [{ id: 'west', x: 0, y: 1, firstNight: 1 }],
    lanes: [{ gateId: 'west', wallSpotId: 'W', points: [{ x: 0.5, y: 1.5 }, { x: 5.5, y: 1.5 }] }],
    nights: [[]],
    kingStart: { x: 0.5, y: 1.5 },
  };
  const content: Content = { ...QUIET, lands: { trap: land } };

  it('first starts again from its lane, then is put back on the lane, and the case is reported', () => {
    const world = createWorld(content, 'trap');
    const s = createGame(world, { seed: 1 });
    order(s, { type: 'startNight' }, world);
    const u = spawnEnemy(s, world, 'marauder', 'west');
    u.enemy!.offset = 0;
    u.y = 1.5;
    s.spawns.push({ atTick: 100000, gateId: 'west', enemy: 'marauder' });   // keeps the night going
    s.events = [];

    for (let i = 0; i < 4 * TICKS_PER_SECOND; i += 1) step(s, world);
    expect(u.x).toBeGreaterThan(2.9);                     // up against the rock
    expect(u.x).toBeLessThan(3);

    for (let i = 0; i < 5 * TICKS_PER_SECOND; i += 1) step(s, world);
    expect(u.enemy!.stuckRetried).toBe(true);
    expect(s.events.some((e) => e.type === 'unitUnstuck')).toBe(false);

    for (let i = 0; i < 6 * TICKS_PER_SECOND; i += 1) step(s, world);
    expect(s.events.filter((e) => e.type === 'unitUnstuck')).toEqual([
      { type: 'unitUnstuck', unitId: u.id, x: expect.closeTo(2.95, 1), y: 1.5, spotId: 'castle' },
    ]);
    expect(u.y).toBe(1.5);
  });
});

describe('an enemy that cannot get to a building it wants', () => {
  // A tower within reach of the lane, shut in by rock on every side.
  const land: LandDef = {
    id: 'shut',
    width: 10,
    height: 5,
    cells: ['####.#####', '##########', '##########', '..........', '##########'],
    castle: { x: 9, y: 3, w: 1, h: 1 },
    spots: [{ id: 'T', kind: 'tower', x: 4, y: 0 }, { id: 'W', kind: 'wall', x: 7, y: 3 }],
    gates: [{ id: 'west', x: 0, y: 3, firstNight: 1 }],
    lanes: [{ gateId: 'west', wallSpotId: 'W', points: [{ x: 0.5, y: 3.5 }, { x: 8.5, y: 3.5 }] }],
    nights: [[]],
    kingStart: { x: 0.5, y: 3.5 },
  };
  const content: Content = { ...QUIET, lands: { shut: land }, combat: { ...QUIET.combat, buildingReach: 3 } };

  it('tries again from its lane, then gives the building up for good and goes on to the castle', () => {
    const world = createWorld(content, 'shut');
    const s = createGame(world, { seed: 1 });
    order(s, { type: 'build', spotId: 'T', variantId: 'arrowtower' }, world);
    order(s, { type: 'startNight' }, world);
    const u = spawnEnemy(s, world, 'marauder', 'west');
    s.events = [];

    const first = run(s, 8, world);                       // level with the tower after some 2 s, stuck 5 s later
    expect(u.enemy).toMatchObject({ targetSpot: 'T', stuckRetried: true, givenUp: [] });
    expect(first.some((e) => e.type === 'unitUnstuck')).toBe(false);

    const then = run(s, 30, world);
    expect(then.filter((e) => e.type === 'unitUnstuck')).toEqual([
      { type: 'unitUnstuck', unitId: u.id, x: expect.any(Number), y: expect.any(Number), spotId: 'T' },
    ]);
    expect(u.enemy!.givenUp).toEqual(['T']);
    expect(then.some((e) => e.type === 'unitAttacked' && e.spotId === 'castle')).toBe(true);
    expect(s.buildings.T.hp).toBe(250);
  });

  it('forgets an old hold-up once it is getting on again', () => {
    const world = createWorld(content, 'shut');
    const s = createGame(world, { seed: 1 });
    order(s, { type: 'startNight' }, world);
    const u = spawnEnemy(s, world, 'marauder', 'west');
    u.enemy!.stuckRetried = true;                         // as after an earlier hold-up
    run(s, 1, world);
    expect(u.enemy!.stuckRetried).toBe(false);
  });
});

