/**
 * The sensible buyer's answer to those that fly is one tower, not all of them: arrows on the tower by
 * the mine of the side they come by, stones where it would have put stones, and the wall of their gate
 * raised after the archers' second level, not before.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { createGame, createWorld } from '../../src/sim';
import { SENSIBLE, batTowers, flyersDue, scouted } from '../../src/balance';

const WORLD = createWorld(CONTENT, 'greenford');
const on = (day: number) => { const s = createGame(WORLD, { seed: 1 }); s.day = day; return s; };
const TOWERS = WORLD.land.spots.filter((s) => s.kind === 'tower');

describe('the answer to those that fly', () => {
  it('is nobody\'s while none is due', () => {
    expect(flyersDue(on(1), WORLD)).toEqual([]);
    expect(batTowers(on(1), WORLD)).toEqual([]);
  });

  it('is the one tower by the mine of the side they come by: west for the fifth night, east for the seventh and the last', () => {
    expect(batTowers(on(5), WORLD)).toEqual(['T3']);
    expect(batTowers(on(7), WORLD)).toEqual(['T4']);
    expect(batTowers(on(9), WORLD)).toEqual(['T3']);
    expect(batTowers(on(10), WORLD)).toEqual(['T4']);
  });

  it('leaves every other tower spot what it would be with nothing in the air', () => {
    const grounded = createWorld({ ...CONTENT, units: { ...CONTENT.units, bat: { ...CONTENT.units.bat, behaviour: 'raider' as const } } }, 'greenford');
    for (const day of [5, 7, 9, 10]) {
      const s = on(day), [answer] = batTowers(s, WORLD);
      expect(scouted(s, WORLD, TOWERS.find((t) => t.id === answer)!)).toBe('arrowtower');
      for (const t of TOWERS.filter((x) => x.id !== answer)) expect(scouted(s, WORLD, t), `day ${day}, ${t.id}`).toBe(scouted(on(day), grounded, t));
    }
    // And on the last night stones are still wished for somewhere.
    expect(TOWERS.map((t) => scouted(on(10), WORLD, t))).toContain('catapult');
  });

  it('asks for the wall of their gate after the archers\' second level', () => {
    const wishes = SENSIBLE.wishes(on(5), WORLD);
    const wall = WORLD.lanes.get('west')!.def.wallSpotId!;
    const at = wishes.findIndex((w) => w.spotId === wall && w.level === 2);
    const archers = WORLD.land.spots.filter((s) => s.kind === 'archers').map((s) => wishes.findIndex((w) => w.spotId === s.id && w.level === 2));
    expect(at).toBeGreaterThan(Math.max(...archers));
    expect(Math.min(...archers)).toBeGreaterThanOrEqual(0);
    const towers = TOWERS.map((t) => wishes.findIndex((w) => w.spotId === t.id && w.level === 2));
    expect(at).toBeLessThan(Math.min(...towers));
  });
});
