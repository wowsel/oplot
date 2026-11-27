/** Plan 14b, task 1: the slow-down. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { addEffect, endNight, kingOf, restoreKing, soldiersOf, speedOf, step, type SlowEffect, type UnitState } from '../../src/sim';
import { WORLD, battle, emptyNight, foe, order, put, run } from '../king/helpers';

const slow = (ticksLeft: number, mul: number): SlowEffect => ({ kind: 'slow', ticksLeft, mul });
const slows = (u: UnitState): SlowEffect[] => u.effects.filter((e): e is SlowEffect => e.kind === 'slow');
const STEP = 1 / 30;

function night() {
  const s = battle();
  emptyNight(s);
  put(s, 13.5, 13.5);
  return s;
}

describe('the speed of a unit', () => {
  it('is its own without a slow-down, the very number; and the share of it with one', () => {
    const s = night();
    const m = foe(s, 'marauder', 'west', 2);
    m.speed = 1.7;
    expect(speedOf(m)).toBe(1.7);
    addEffect(m, slow(45, 0.7));
    expect(speedOf(m)).toBe(1.7 * 0.7);
  });
});

describe('a slow-down put on a unit', () => {
  const unit = () => foe(night(), 'marauder', 'west', 2);

  it('is one: a stronger one takes the place of the share and of the time', () => {
    const m = unit();
    addEffect(m, slow(60, 0.7));
    const [first] = slows(m);
    addEffect(m, slow(20, 0.4));
    expect(slows(m)).toEqual([slow(20, 0.4)]);
    expect(slows(m)[0]).toBe(first);
  });

  it('an equal one lengthens the time to the longer of the two', () => {
    const m = unit();
    addEffect(m, slow(30, 0.7));
    const [first] = slows(m);
    addEffect(m, slow(45, 0.7));
    expect(slows(m)).toEqual([slow(45, 0.7)]);
    addEffect(m, slow(10, 0.7));
    expect(slows(m)).toEqual([slow(45, 0.7)]);
    expect(slows(m)[0]).toBe(first);
  });

  it('a weaker one does nothing, however long', () => {
    const m = unit();
    addEffect(m, slow(10, 0.4));
    const [first] = slows(m);
    addEffect(m, slow(900, 0.7));
    expect(slows(m)).toEqual([slow(10, 0.4)]);
    expect(slows(m)[0]).toBe(first);
  });

  it('is not the record it was given: the giver may use his own again', () => {
    const m = unit();
    const given = slow(45, 0.7);
    addEffect(m, given);
    expect(slows(m)[0]).not.toBe(given);
    expect(m.effects).toHaveLength(1);
  });

  it('does not stun', () => {
    const s = night();
    const m = foe(s, 'marauder', 'west', 2);
    addEffect(m, slow(45, 0.5));
    const before = m.x;
    step(s, WORLD);
    expect(m.x).toBeGreaterThan(before);
  });
});

describe('a slowed enemy', () => {
  it('walks 45 steps at the share of its speed when the slow-down was for 45, and the 46th at its own', () => {
    const s = night();
    const m = foe(s, 'marauder', 'west', 2);
    step(s, WORLD);
    addEffect(m, slow(45, 0.5));
    const walked: number[] = [];
    for (let i = 0; i < 46; i += 1) {
      const [x, y] = [m.x, m.y];
      step(s, WORLD);
      walked.push(Math.hypot(m.x - x, m.y - y));
      expect(slows(m).length, `after step ${i + 1}`).toBe(i < 44 ? 1 : 0);
    }
    const full = CONTENT.units.marauder.speed * STEP;
    for (const d of walked.slice(0, 45)) expect(d).toBeCloseTo(full * 0.5, 10);
    expect(walked[45]).toBeCloseTo(full, 10);
    expect(m.effects).toEqual([]);
  });

  it('is counted along its lane as far as it has walked, to within a step at the end of the slow-down', () => {
    const s = night();
    const m = foe(s, 'marauder', 'west', 1);
    step(s, WORLD);
    const [x, progress] = [m.x, m.enemy!.progress];
    addEffect(m, slow(45, 0.4));
    for (let i = 0; i < 45; i += 1) step(s, WORLD);
    expect(m.enemy!.mode).toBe('lane');
    const walked = Math.abs(m.x - x), counted = m.enemy!.progress - progress;
    expect(walked).toBeCloseTo(CONTENT.units.marauder.speed * STEP * 0.4 * 45, 6);
    expect(Math.abs(counted - walked)).toBeLessThanOrEqual(CONTENT.units.marauder.speed * STEP + 1e-9);
  });

  it('is not taken for a stuck one in twenty seconds: neither on its lane nor on its way to a building', () => {
    const s = battle();
    order(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    emptyNight(s);
    put(s, 13.5, 13.5);
    s.buildings.W1.hp = 1e9;
    const onLane = foe(s, 'ram', 'east', 1);
    const toWall = foe(s, 'marauder', 'west', 3);
    const events = [];
    for (let i = 0; i < 20; i += 1) {
      // Slowed anew every second, each time for a second and a half: slowed all the while.
      addEffect(onLane, slow(45, 0.4));
      addEffect(toWall, slow(45, 0.4));
      events.push(...run(s, 1));
    }
    expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
    expect(toWall.enemy!.targetSpot).toBe('W1');
    expect(toWall.attacking).toBe(true);
    expect(onLane.enemy!.progress).toBeGreaterThan(1 + CONTENT.units.ram.speed * 0.4 * 15);
  });
});

describe('a slowed king', () => {
  it('walks at the share of his speed', () => {
    const s = night();
    const k = put(s, 13.5, 13.5);
    order(s, { type: 'move', x: 1, y: 0 });
    addEffect(k, slow(10, 0.5));
    const x = k.x;
    step(s, WORLD);
    expect(k.x - x).toBeCloseTo(CONTENT.units.king.speed * STEP * 0.5, 10);
  });
});

describe('a slowed unit thrown back', () => {
  it('flies as any other: the slow-down is of its walking only', () => {
    const s = night();
    const m = foe(s, 'marauder', 'west', 4);
    addEffect(m, slow(45, 0.4));
    m.effects.push({ kind: 'knockback', ticksLeft: 5, dx: -0.2, dy: 0 });
    const x = m.x;
    step(s, WORLD);
    expect(m.x - x).toBeCloseTo(-0.2, 10);
  });
});

describe('the morning', () => {
  it('finds nobody slowed: neither the soldiers nor the king', () => {
    const s = battle();
    order(s, { type: 'build', spotId: 'BI1', variantId: 'spearmen' });
    emptyNight(s);
    const [soldier] = soldiersOf(s, 'BI1');
    addEffect(soldier, slow(900, 0.4));
    addEffect(kingOf(s)!, slow(900, 0.4));
    endNight(s, WORLD);
    expect(soldiersOf(s, 'BI1').every((u) => u.effects.length === 0)).toBe(true);
    expect(kingOf(s)!.effects).toEqual([]);
    addEffect(kingOf(s)!, slow(900, 0.4));
    restoreKing(s, WORLD);
    expect(kingOf(s)!.effects).toEqual([]);
  });
});
