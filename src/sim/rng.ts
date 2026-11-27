/** Deterministic random numbers. The simulation never calls Math.random. */

/** Advances the generator stored in `holder.rng` and returns a number in [0, 1). Mulberry32. */
export function nextRandom(holder: { rng: number }): number {
  holder.rng = (holder.rng + 0x6d2b79f5) | 0;
  let t = holder.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Seed for one night, derived from the battle seed and the day, so a replayed night is identical. */
export function nightSeed(battleSeed: number, day: number): number {
  let h = (battleSeed ^ Math.imul(day, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) | 0;
}
