import { describe, expect, it } from 'vitest';
import { distToRect, distanceField, downhill, leftAt, nearestInRect, pointAt, project, trackOf } from '../../src/sim';

describe('rectangles', () => {
  const r = { x: 2, y: 2, w: 2, h: 1 };

  it('measure the distance to the nearest edge or corner, and zero inside', () => {
    expect(distToRect({ x: 3, y: 2.5 }, r)).toBe(0);
    expect(distToRect({ x: 0, y: 2.5 }, r)).toBe(2);
    expect(distToRect({ x: 3, y: 5 }, r)).toBe(2);
    expect(distToRect({ x: 7, y: 7 }, r)).toBe(5);
  });

  it('give the nearest point', () => {
    expect(nearestInRect({ x: 0, y: 0 }, r)).toEqual({ x: 2, y: 2 });
    expect(nearestInRect({ x: 3, y: 9 }, r)).toEqual({ x: 3, y: 3 });
  });
});

describe('tracks', () => {
  const t = trackOf([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }]);

  it('know their length and where each point lies', () => {
    expect(t.length).toBe(7);
    expect(t.at).toEqual([0, 4, 7]);
  });

  it('give the point at a distance, holding it within the track', () => {
    expect(pointAt(t, 2)).toEqual({ x: 2, y: 0 });
    expect(pointAt(t, 5)).toEqual({ x: 4, y: 1 });
    expect(pointAt(t, -3)).toEqual({ x: 0, y: 0 });
    expect(pointAt(t, 99)).toEqual({ x: 4, y: 3 });
  });

  it('point to the left of the direction of travel', () => {
    expect(leftAt(t, 1)).toEqual({ x: 0, y: -1 });       // going east on a screen where y grows downward
    expect(leftAt(t, 6)).toEqual({ x: 1, y: -0 });       // going south
  });

  it('project a point onto the nearest segment', () => {
    expect(project(t, { x: 1, y: 2 })).toEqual({ d: 1, distance: 2 });
    expect(project(t, { x: 6, y: 2 })).toEqual({ d: 6, distance: 2 });
    expect(project(t, { x: -3, y: 4 })).toEqual({ d: 0, distance: 5 });
  });
});

describe('distance fields', () => {
  // 5×3: a wall with a gap in the middle row.
  //   . . # . .
  //   . . . . .
  //   . . # . .
  const w = 5, h = 3;
  const cost = new Float32Array(w * h).fill(1);
  cost[2] = Infinity;
  cost[12] = Infinity;
  const goal = 4;                                         // top-right corner

  it('count steps around obstacles, a diagonal step as √2', () => {
    const f = distanceField(w, h, cost, [goal]);
    expect(f[4]).toBe(0);
    expect(f[3]).toBe(1);
    expect(f[8]).toBeCloseTo(Math.SQRT2);                 // (3,1) is diagonal to the goal
    expect(f[7]).toBeCloseTo(1 + Math.SQRT2);             // (2,1) → (3,1) → goal; (2,1) → (3,0) would cut the wall's corner
    expect(f[2]).toBe(Infinity);
  });

  it('never cut a blocked corner', () => {
    const f = distanceField(w, h, cost, [goal]);
    // From (1,0) the diagonal to (2,1) passes the corner of the wall at (2,0), so the way is (1,1) → (2,1).
    expect(f[1]).toBeCloseTo(f[7] + 2);
    expect(downhill(w, h, cost, f, 1)).toBe(6);
  });

  it('prefer a longer open way to a short costly one, and take the costly one when there is no other', () => {
    const pricey = cost.slice();
    pricey[7] = 20;                                       // the gap is now expensive, and it is the only way
    expect(distanceField(w, h, pricey, [goal])[6]).toBeGreaterThan(20);
    const open = pricey.slice();
    open[2] = 1;                                          // the top of the wall opens
    expect(distanceField(w, h, open, [goal])[6]).toBeLessThan(5);
  });

  it('lead downhill to the goal and stop there', () => {
    const f = distanceField(w, h, cost, [goal]);
    let c = 10, steps = 0;                                // bottom-left corner
    while (downhill(w, h, cost, f, c) !== -1 && steps < 20) { c = downhill(w, h, cost, f, c); steps += 1; }
    expect(c).toBe(goal);
    expect(downhill(w, h, cost, f, goal)).toBe(-1);
  });

  it('spread from a goal that is itself a blocked cell, and lead up to it', () => {
    const f = distanceField(w, h, cost, [2]);
    expect([f[2], f[1], f[3]]).toEqual([0, 1, 1]);
    expect(downhill(w, h, cost, f, 1)).toBe(2);
    expect(f[7]).toBe(1);
  });
});
