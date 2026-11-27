import { describe, expect, it } from 'vitest';
import { nextRandom, nightSeed } from '../../src/sim';

describe('nextRandom', () => {
  it('gives the same sequence for the same seed', () => {
    const a = { rng: 7 };
    const b = { rng: 7 };
    const seqA = Array.from({ length: 5 }, () => nextRandom(a));
    const seqB = Array.from({ length: 5 }, () => nextRandom(b));
    expect(seqA).toEqual(seqB);
  });

  it('stays in [0, 1) and does not repeat a single value', () => {
    const h = { rng: 1 };
    const values = Array.from({ length: 1000 }, () => nextRandom(h));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(new Set(values).size).toBeGreaterThan(990);
  });

  it('gives different sequences for different seeds', () => {
    expect(nextRandom({ rng: 1 })).not.toBe(nextRandom({ rng: 2 }));
  });
});

describe('nightSeed', () => {
  it('is stable for the same battle and day', () => {
    expect(nightSeed(42, 3)).toBe(nightSeed(42, 3));
  });

  it('differs between days and between battles', () => {
    const seeds = new Set([nightSeed(42, 1), nightSeed(42, 2), nightSeed(42, 3), nightSeed(43, 1)]);
    expect(seeds.size).toBe(4);
  });

  it('is a 32-bit integer', () => {
    const s = nightSeed(123456789, 10);
    expect(Number.isInteger(s)).toBe(true);
    expect(s).toBe(s | 0);
  });
});
