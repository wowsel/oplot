import { describe, expect, it } from 'vitest';
import { VoiceLimiter } from '../../src/audio/limiter';

const cue = (key: string, gain = 1, ms = 300) => ({ key, gain, ms });

describe('the limit on voices', () => {
  it('lets no more than three of the same sound start within 80 ms', () => {
    const v = new VoiceLimiter();
    const took = v.admit([cue('blade.hit'), cue('blade.hit'), cue('blade.hit'), cue('blade.hit'), cue('arrow.hit')], 1000);
    expect(took.filter((c) => c.key === 'blade.hit')).toHaveLength(3);
    expect(took.some((c) => c.key === 'arrow.hit')).toBe(true);
    expect(v.admit([cue('blade.hit')], 1050)).toHaveLength(0);
    // Once the window has passed the sound may come again.
    expect(v.admit([cue('blade.hit')], 1081)).toHaveLength(1);
  });

  it('keeps the loudest when there are too many of one sound: the quiet and far ones go first', () => {
    const v = new VoiceLimiter();
    const took = v.admit([cue('bite', 0.2), cue('bite', 0.9), cue('bite', 0.5), cue('bite', 0.1), cue('bite', 0.7)], 0);
    expect(took.map((c) => c.gain).sort()).toEqual([0.5, 0.7, 0.9]);
  });

  it('plays no more than 24 voices at once, and frees a voice when its sound is over', () => {
    const v = new VoiceLimiter();
    const many = Array.from({ length: 40 }, (_, i) => cue(`k${i}`, 1 - i / 100, 500));
    expect(v.admit(many, 0)).toHaveLength(24);
    expect(v.playing(100)).toBe(24);
    expect(v.admit([cue('late')], 200)).toHaveLength(0);
    expect(v.playing(501)).toBe(0);
    expect(v.admit([cue('late')], 501)).toHaveLength(1);
  });

  it('forgets everything when told to: a new battle starts quiet', () => {
    const v = new VoiceLimiter();
    v.admit([cue('a'), cue('a'), cue('a')], 0);
    v.reset();
    expect(v.admit([cue('a')], 10)).toHaveLength(1);
  });
});

describe('the ceiling of the mix', () => {
  it('leaves a quiet sound as it is and never lets anything reach the top of the scale', async () => {
    const { ceilingCurve } = await import('../../src/audio/engine');
    const c = ceilingCurve(2001);
    const at = (x: number) => c[Math.round(((x + 1) / 2) * 2000)];
    expect(at(0.5)).toBeCloseTo(0.5, 3);
    expect(at(-0.3)).toBeCloseTo(-0.3, 3);
    expect(Math.max(...c.map(Math.abs))).toBeLessThan(0.95);
    // It rises all the way: a louder sound is never made quieter than a softer one.
    for (let i = 1; i < c.length; i += 1) expect(c[i]).toBeGreaterThanOrEqual(c[i - 1]);
  });
});
