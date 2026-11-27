import { describe, expect, it } from 'vitest';
import {
  DAWN_LIGHT, DAWN_SEC, DAY_LIGHT, DUSK_LIGHT, DUSK_SEC, FrameWatch, NIGHT_LIGHT, SLOW_FOR_MS, SLOW_FRAME_MS,
  flicker, lightAt, stepNight, sunrise,
} from '../../src/view/mood';

describe('the turn of day and night', () => {
  it('takes about a second to fall and a little longer to lift, at an even pace', () => {
    let n = 0, t = 0;
    while (n < 1) { n = stepNight(n, true, 1 / 60); t += 1 / 60; }
    expect(t).toBeCloseTo(DUSK_SEC, 1);
    t = 0;
    while (n > 0) { n = stepNight(n, false, 1 / 60); t += 1 / 60; }
    expect(t).toBeCloseTo(DAWN_SEC, 1);
  });

  it('stays within day and night whatever the frame', () => {
    expect(stepNight(0.9, true, 10)).toBe(1);
    expect(stepNight(0.1, false, 10)).toBe(0);
    expect(stepNight(0.4, true, -1)).toBe(0.4);
    expect(stepNight(1, true, 0.016)).toBe(1);
    expect(stepNight(0, false, 0.016)).toBe(0);
  });

  it('goes from daylight to the blue of the night through a sunset, and back through a sunrise', () => {
    expect(lightAt(0, true)).toEqual(DAY_LIGHT);
    expect(lightAt(0, false)).toEqual(DAY_LIGHT);
    expect(lightAt(1, true)).toEqual(NIGHT_LIGHT);
    expect(lightAt(1, false)).toEqual(NIGHT_LIGHT);
    expect(lightAt(0.45, true)).toEqual(DUSK_LIGHT);
    expect(lightAt(0.45, false)).toEqual(DAWN_LIGHT);
    expect(lightAt(-3, true)).toEqual(DAY_LIGHT);
    expect(lightAt(7, false)).toEqual(NIGHT_LIGHT);
  });

  it('never jumps: a small step in time is a small step in colour', () => {
    for (const toNight of [true, false]) {
      let before = lightAt(0, toNight);
      for (let n = 0.01; n <= 1.0001; n += 0.01) {
        const now = lightAt(n, toNight);
        expect(Math.abs(now.r - before.r) + Math.abs(now.g - before.g) + Math.abs(now.b - before.b)).toBeLessThan(16);
        before = now;
      }
    }
  });

  it('is warm in the middle: more red than blue at dusk and at sunrise, more blue than red at night', () => {
    expect(lightAt(0.45, true).r).toBeGreaterThan(lightAt(0.45, true).b);
    expect(lightAt(0.45, false).r).toBeGreaterThan(lightAt(0.45, false).b);
    expect(NIGHT_LIGHT.b).toBeGreaterThan(NIGHT_LIGHT.r);
  });

  it('washes the scene with gold only while the night lifts', () => {
    expect(sunrise(0.5, true)).toBe(0);
    expect(sunrise(0, false)).toBeCloseTo(0, 9);
    expect(sunrise(1, false)).toBeCloseTo(0, 9);
    expect(sunrise(0.5, false)).toBeCloseTo(1, 9);
    expect(sunrise(0.25, false)).toBeGreaterThan(0);
  });

  it('lets a flame waver a little and no more', () => {
    let lo = 2, hi = 0;
    for (let ms = 0; ms < 20_000; ms += 13) {
      const f = flicker(ms, 3);
      lo = Math.min(lo, f);
      hi = Math.max(hi, f);
    }
    expect(lo).toBeGreaterThan(0.85);
    expect(hi).toBeLessThan(1.15);
    expect(hi - lo).toBeGreaterThan(0.1);
    expect(flicker(500, 1)).not.toBe(flicker(500, 2));
  });
});

describe('watching the frames', () => {
  const run = (watch: FrameWatch, frameMs: number, forMs: number): boolean => {
    let slow = false;
    for (let t = 0; t < forMs; t += frameMs) slow = watch.feed(frameMs) || slow;
    return slow;
  };

  it('is content with a machine that keeps up', () => {
    expect(run(new FrameWatch(), 16.7, 20_000)).toBe(false);
    expect(run(new FrameWatch(), SLOW_FRAME_MS - 4, 20_000)).toBe(false);
  });

  it('calls a machine slow after a couple of seconds of bad frames, not sooner', () => {
    const watch = new FrameWatch();
    expect(run(watch, 50, SLOW_FOR_MS - 400)).toBe(false);
    expect(run(watch, 50, 1500)).toBe(true);
  });

  it('forgives a stumble: a few bad frames among good ones', () => {
    const watch = new FrameWatch();
    for (let i = 0; i < 40; i += 1) {
      expect(run(watch, 60, 300)).toBe(false);
      expect(run(watch, 16, 2000)).toBe(false);
    }
  });

  it('does not take a pause or a hidden tab for a slow machine', () => {
    const watch = new FrameWatch();
    expect(run(watch, 50, SLOW_FOR_MS - 300)).toBe(false);
    expect(watch.feed(4000)).toBe(false);
    expect(run(watch, 50, SLOW_FOR_MS - 300)).toBe(false);
    expect(watch.feed(0)).toBe(false);
    expect(watch.feed(Number.NaN)).toBe(false);
  });

  it('starts anew when told to', () => {
    const watch = new FrameWatch();
    run(watch, 50, SLOW_FOR_MS - 200);
    watch.reset();
    expect(run(watch, 50, SLOW_FOR_MS - 600)).toBe(false);
  });
});
