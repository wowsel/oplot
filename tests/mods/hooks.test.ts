import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, damageBuilding, drainEvents, endNight, fromSave, toSave, transformSchedule, type NightSchedule } from '../../src/sim';
import { HIT, TEST_CONTENT, accept, game, quietNight, world } from './fixtures';

describe('damage to a building', () => {
  it('can be weakened by a modifier', () => {
    const s = game(['thickWalls'], [], 100);
    accept(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    accept(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, 'W1', 100, HIT);
    damageBuilding(s, world, 'T1', 100, HIT);
    expect([s.buildings.W1.hp, s.buildings.T1.hp]).toEqual([250, 150]);
  });

  it('can be cancelled: nothing is taken and nothing is reported', () => {
    const s = game(['ghostMills'], [], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    accept(s, { type: 'startNight' });
    drainEvents(s);
    damageBuilding(s, world, 'M1', 9999, HIT);
    expect(s.buildings.M1).toMatchObject({ hp: 150, destroyedTonight: false });
    expect(drainEvents(s)).toEqual([]);
  });

  it('treats an answer that is not a number as a cancelled hit', () => {
    const s = game(['brokenTowers'], [], 100);
    accept(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, 'T1', 100, HIT);
    expect(s.buildings.T1.hp).toBe(250);
  });

  it('passes through the modifiers in order, each seeing what the previous one left', () => {
    const s = game(['thickWalls', 'lastStand'], [], 100);
    accept(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, 'W1', 500, HIT);            // halved to 250, the wall has 300
    expect(s.buildings.W1.hp).toBe(50);
  });

  it('lets a modifier keep the castle alive once per battle, remembering that it did', () => {
    const s = game(['lastStand']);
    expect(s.modState).toEqual({ lastStand: { used: false } });
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, CASTLE_SPOT, 300, HIT);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(500);
    expect(s.modState.lastStand).toEqual({ used: false });
    damageBuilding(s, world, CASTLE_SPOT, 9999, HIT);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(1);
    expect(s.modState.lastStand).toEqual({ used: true });
    endNight(s, world);
    expect(s.phase).toBe('day');

    accept(s, { type: 'startNight' });
    damageBuilding(s, world, CASTLE_SPOT, 9999, HIT);
    endNight(s, world);
    expect(s.phase).toBe('lost');
  });

  it('asks about the fall only after the hit is final: a hit made survivable does not use up the rescue', () => {
    const s = game(['lastStand', 'moat']);
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, CASTLE_SPOT, 5000, HIT);     // a tenth gets through: 500 of 800
    expect(s.buildings[CASTLE_SPOT].hp).toBe(300);
    expect(s.modState.lastStand).toEqual({ used: false });
    damageBuilding(s, world, CASTLE_SPOT, 5000, HIT);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(1);
    expect(s.modState.lastStand).toEqual({ used: true });
  });

  it('keeps what the modifier remembers across a save', () => {
    const s = game(['lastStand']);
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, CASTLE_SPOT, 9999, HIT);
    endNight(s, world);
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, world))), TEST_CONTENT)!;
    expect(loaded.modState).toEqual({ lastStand: { used: true } });
    accept(loaded, { type: 'startNight' });
    damageBuilding(loaded, world, CASTLE_SPOT, 9999, HIT);
    expect(loaded.buildings[CASTLE_SPOT].hp).toBe(0);
  });
});

describe('the schedule of a night', () => {
  const schedule: NightSchedule = [
    { atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 6 }] },
    { atSec: 10, gateId: 'east', units: [{ enemy: 'hound', count: 5 }, { enemy: 'armored', count: 1 }] },
  ];
  const counts = (s: NightSchedule) => s.map((w) => w.units.map((u) => u.count));

  it('comes back as it was when no modifier changes it', () => {
    expect(transformSchedule(game(), world, schedule)).toBe(schedule);
  });

  it('is changed by a modifier without touching the original', () => {
    const out = transformSchedule(game([], ['horde']), world, schedule);
    expect(counts(out)).toEqual([[9], [7, 2]]);          // 6 × 1.4 = 8.4, 5 × 1.4 = 7, 1 × 1.4 = 1.4
    expect(counts(schedule)).toEqual([[6], [5, 1]]);
  });

  it('goes through the modifiers in the order of the game data, whichever slots they were put in', () => {
    const expected = [[10], [8, 3]];                      // horde first, then stragglers
    expect(counts(transformSchedule(game([], ['horde', 'stragglers']), world, schedule))).toEqual(expected);
    expect(counts(transformSchedule(game([], ['stragglers', 'horde']), world, schedule))).toEqual(expected);
  });

  it('lets building variants add to the night before perks and mutations see it', () => {
    const s = game([], ['horde'], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'stonemill' });
    const out = transformSchedule(s, world, schedule);
    expect(out).toHaveLength(3);
    expect(out[2]).toEqual({ atSec: 5, gateId: 'west', units: [{ enemy: 'hound', count: 3 }] });   // 2 × 1.4 = 2.8
  });

  it('is still there after a quiet night: the chain keeps no state of its own', () => {
    const s = game([], ['horde']);
    quietNight(s);
    expect(counts(transformSchedule(s, world, schedule))).toEqual([[9], [7, 2]]);
  });
});
