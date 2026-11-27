import { describe, expect, it } from 'vitest';
import { fallPose, recoilAt } from '../../src/view/fall';

describe('the throw of a blow', () => {
  it('goes out at once and comes back, and is nothing before and after', () => {
    expect(recoilAt(-0.1)).toBe(0);
    expect(recoilAt(0)).toBe(0);
    expect(recoilAt(0.25)).toBeCloseTo(1, 5);
    expect(recoilAt(0.6)).toBeGreaterThan(0);
    expect(recoilAt(0.6)).toBeLessThan(1);
    expect(recoilAt(1)).toBe(0);
    expect(recoilAt(Number.NaN)).toBe(0);
    for (let t = 0; t <= 1; t += 0.05) expect(recoilAt(t)).toBeLessThanOrEqual(1);
  });
});

describe('a fall', () => {
  it('starts upright, goes over faster and faster, a little past flat, and settles', () => {
    expect(fallPose(0)).toEqual({ turn: 0, drop: 0 });
    const a = fallPose(0.2).turn, b = fallPose(0.4).turn, c = fallPose(0.6).turn;
    expect(b - a).toBeLessThan(c - b);
    let most = 0;
    for (let t = 0; t <= 1; t += 0.02) most = Math.max(most, fallPose(t).turn);
    expect(most).toBeGreaterThan(1);
    expect(most).toBeLessThan(1.2);
    expect(fallPose(1)).toEqual({ turn: 1, drop: 1 });
    expect(fallPose(7)).toEqual({ turn: 1, drop: 1 });
  });
});
