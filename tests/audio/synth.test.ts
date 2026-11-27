import { describe, expect, it } from 'vitest';
import { MIX } from '../../src/audio/mix';
import { SYNTH, tarBurn } from '../../src/audio/synth';

describe('the sounds the game makes itself', () => {
  it('each is the same every time, within the scale, and has a place in the mix', () => {
    for (const [key, make] of Object.entries(SYNTH)) {
      const a = make(22050), b = make(22050);
      expect(a.length).toBeGreaterThan(22050 * 0.3);
      expect(Array.from(a.subarray(0, 2000))).toEqual(Array.from(b.subarray(0, 2000)));
      let peak = 0;
      for (const v of a) { expect(Number.isFinite(v)).toBe(true); peak = Math.max(peak, Math.abs(v)); }
      expect(peak).toBeGreaterThan(0.3);
      expect(peak).toBeLessThanOrEqual(0.81);
      expect(MIX[key]).toBeGreaterThan(0);
      expect(MIX[key]).toBeLessThan(0.5);
    }
  });

  it('a throw and a burst end in silence; the burning tar comes round without a step', () => {
    for (const key of ['strike.tar.throw', 'strike.tar.splash']) {
      const d = SYNTH[key](22050);
      expect(Math.abs(d[d.length - 1])).toBeLessThan(0.01);
    }
    const loop = tarBurn(22050);
    let step = 0;
    for (let i = 1; i < loop.length; i += 1) step = Math.max(step, Math.abs(loop[i] - loop[i - 1]));
    // The step from the last sample to the first is no larger than the steps inside the loop.
    expect(Math.abs(loop[0] - loop[loop.length - 1])).toBeLessThanOrEqual(step);
  });
});
