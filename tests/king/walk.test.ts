import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { createGame, damageBuilding, fromSave, issue, replay, sealLog, startLog, step, toSave } from '../../src/sim';
import { WORLD, battle, emptyNight, king, order, put, refused, run } from './helpers';

describe('walking', () => {
  it('goes where the player holds, 3.4 cells a second, by day and by night', () => {
    const s = battle();
    order(s, { type: 'move', x: 1, y: 0 });
    run(s, 1);
    expect(king(s).x).toBeCloseTo(16.4);
    expect(king(s).y).toBe(9.5);
    expect(s.king).toMatchObject({ faceX: 1, faceY: 0 });
    emptyNight(s);
    order(s, { type: 'move', x: 0, y: 1 });
    run(s, 0.5);
    expect(king(s).y).toBeCloseTo(9.5 + 1.7);
    expect(s.king).toMatchObject({ faceX: 0, faceY: 1 });
  });

  it('stops on (0, 0), keeps facing the way he went, and goes slower on a direction held lightly', () => {
    const s = battle();
    order(s, { type: 'move', x: -0.5, y: 0 });
    run(s, 1);
    expect(king(s).x).toBeCloseTo(13 - 1.7);
    order(s, { type: 'move', x: 0, y: 0 });
    run(s, 1);
    expect(king(s).x).toBeCloseTo(13 - 1.7);
    expect(s.king).toMatchObject({ faceX: -1, faceY: 0 });
  });

  it('never goes faster than his speed: a longer direction is cut to length 1', () => {
    const s = battle();
    order(s, { type: 'move', x: 3, y: 4 });
    expect(s.king.moveX).toBeCloseTo(0.6);
    expect(s.king.moveY).toBeCloseTo(0.8);
    const from = { x: king(s).x, y: king(s).y };
    run(s, 0.5);
    expect(Math.hypot(king(s).x - from.x, king(s).y - from.y)).toBeCloseTo(1.7);
  });

  it('refuses a direction that is not a number, and any direction once the battle is over', () => {
    const s = battle();
    refused(s, { type: 'move', x: NaN, y: 0 }, 'bad-direction');
    refused(s, { type: 'move', x: 0, y: Infinity }, 'bad-direction');
    expect(s.king).toMatchObject({ moveX: 0, moveY: 0 });
    s.phase = 'lost';
    refused(s, { type: 'move', x: 1, y: 0 }, 'wrong-phase');
  });

  it('is stopped by rock, by water and by the edge of the land, and slides along them', () => {
    const s = battle();
    put(s, 8.5, 12.5);                                    // east of the ridge in column 7, three rows above the river
    order(s, { type: 'move', x: -1, y: 0 });
    run(s, 2);
    expect(king(s).x).toBeGreaterThanOrEqual(8);          // the ridge
    expect(king(s).x).toBeLessThan(8.2);
    order(s, { type: 'move', x: -0.6, y: 0.8 });          // into the ridge and down: slides down to the river
    run(s, 3);
    expect(king(s).x).toBeLessThan(8.2);
    expect(king(s).y).toBeGreaterThan(13.8);
    expect(king(s).y).toBeLessThan(14);
    put(s, 24.5, 8.5);
    order(s, { type: 'move', x: 1, y: 0 });
    run(s, 2);
    expect(king(s).x).toBeLessThan(26);
    expect(king(s).x).toBeGreaterThan(25.8);
  });

  it('is stopped by buildings but walks through his own walls', () => {
    const s = battle();
    order(s, { type: 'build', spotId: 'W1', variantId: 'wall' });      // column 7, rows 6 to 8
    order(s, { type: 'build', spotId: 'T2', variantId: 'arrowtower' }); // cell (10, 9)
    put(s, 12.5, 9.5);
    order(s, { type: 'move', x: -1, y: 0 });
    run(s, 2);
    expect(king(s).x).toBeGreaterThanOrEqual(11);         // the tower
    expect(king(s).x).toBeLessThan(11.2);
    put(s, 9.5, 7.5);
    run(s, 2);
    expect(king(s).x).toBeLessThan(6);                    // through the wall and on
  });

  it('is moved out to the nearest free cell when a building goes up where he stands', () => {
    const s = battle();
    put(s, 10.3, 9.6);                                    // on the spot of T2
    order(s, { type: 'build', spotId: 'T2', variantId: 'arrowtower' });
    step(s, WORLD);
    expect([king(s).x, king(s).y]).toEqual([9.5, 9.5]);   // the middle of the cell to the left is the nearest
  });

  it('is moved out before the night as well, when the night starts right after the building went up', () => {
    const s = battle();
    put(s, 10.3, 9.6);
    order(s, { type: 'build', spotId: 'T2', variantId: 'arrowtower' });
    order(s, { type: 'startNight' });                     // no step in between
    expect([king(s).x, king(s).y]).toEqual([9.5, 9.5]);
  });

  it('is moved out as well when a building he stands on is rebuilt in the morning', () => {
    const s = battle();
    order(s, { type: 'build', spotId: 'T3', variantId: 'arrowtower' });   // cell (3, 9)
    emptyNight(s);
    damageBuilding(s, WORLD, 'T3', 9999, { via: 'effect' });
    put(s, 3.5, 9.5);
    s.spawns = [];
    run(s, 2 / 30);                                       // the night ends, the tower is back, the day's first step
    expect(s.phase).toBe('day');
    expect(s.buildings.T3.hp).toBe(250);
    expect(Math.floor(king(s).x) === 3 && Math.floor(king(s).y) === 9).toBe(false);
  });

  it('stays where he is through the night and the morning', () => {
    const s = battle();
    put(s, 4.5, 11.5);
    order(s, { type: 'startNight' });
    s.spawns = [];
    run(s, 1 / 30);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    expect(king(s)).toMatchObject({ x: 4.5, y: 11.5 });
    expect(s.units).toHaveLength(1);
  });
});

describe('a loaded battle', () => {
  it('finds the king at the starting point, standing still, wherever he had walked', () => {
    const s = battle();
    order(s, { type: 'move', x: 1, y: 0 });
    run(s, 1);
    expect(king(s).x).toBeGreaterThan(13);
    const save = toSave(s, WORLD);
    expect(JSON.stringify(save)).not.toContain('king');
    const loaded = fromSave(JSON.parse(JSON.stringify(save)), CONTENT)!;
    expect(loaded.units).toEqual(createGame(WORLD, { seed: 42 }).units);
    expect(loaded.king).toMatchObject({ onField: true, moveX: 0, moveY: 0 });
  });
});

describe('the journal', () => {
  it('plays the king\'s walk back', () => {
    const s = createGame(WORLD, { seed: 3 });
    const log = startLog(s);
    issue(s, WORLD, log, { type: 'move', x: -1, y: 0 });
    for (let i = 0; i < 45; i += 1) step(s, WORLD);
    issue(s, WORLD, log, { type: 'move', x: 0, y: -1 });
    issue(s, WORLD, log, { type: 'startNight' });
    for (let i = 0; i < 300; i += 1) step(s, WORLD);
    sealLog(s, log);
    expect(replay(CONTENT, JSON.parse(JSON.stringify(log))).state).toEqual(s);
  });
});
