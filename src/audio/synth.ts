/**
 * Sounds the game makes itself, sample by sample, where the art has no file for them: the tar tower's
 * throw, the burst of its glob and the low bubbling of its tar; a catapult's stone of fire and the
 * tarred catching fire from it. Each is the same every time
 * it is made — its noise comes from a counted sequence, not from chance — and the list of the art's
 * sounds takes its place the day it names the same key.
 */

/** A counted sequence of numbers in 0…1 that looks like chance. */
function sequence(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Noise with its top taken off: each sample leans on the one before. `keep` near 1 leaves only a rumble. */
function dullNoise(n: number, keep: number, next: () => number): Float32Array {
  const out = new Float32Array(n);
  let v = 0;
  for (let i = 0; i < n; i += 1) {
    v = v * keep + (next() * 2 - 1) * (1 - keep);
    out[i] = v;
  }
  return out;
}

/** Brings the loudest sample to `peak`. */
function level(d: Float32Array, peak: number): Float32Array {
  let top = 0;
  for (const v of d) top = Math.max(top, Math.abs(v));
  if (top > 0) for (let i = 0; i < d.length; i += 1) d[i] = (d[i] / top) * peak;
  return d;
}

/** A bubble: a short tone that rises as it bursts. Added into `d` from `at` seconds. */
function bubble(d: Float32Array, rate: number, at: number, hz: number, sec: number, loud: number): void {
  const n = Math.floor(sec * rate), from = Math.floor(at * rate);
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i / n;
    phase += (2 * Math.PI * hz * (1 + 0.9 * k * k)) / rate;
    // Round at both ends, loudest a third of the way.
    const env = Math.sin(Math.PI * Math.min(1, k * 1.5)) * (1 - k);
    d[(from + i) % d.length] += Math.sin(phase) * env * loud;
  }
}

/**
 * The throw, 0.42 s: a heavy "glop" — a low tone falling from about 150 to 70 Hz that dies in a third
 * of a second, a bubble bursting on top of it at the start — and under it a dull rush of air that
 * swells and is gone as the glob leaves.
 */
export function tarThrow(rate: number): Float32Array {
  const n = Math.floor(0.42 * rate);
  const d = new Float32Array(n);
  const rush = dullNoise(n, 0.93, sequence(11));
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / rate;
    phase += (2 * Math.PI * (70 + 80 * Math.exp(-t * 14))) / rate;
    const thump = Math.sin(phase) * Math.min(1, t / 0.006) * Math.exp(-t * 11);
    const swell = Math.sin(Math.PI * Math.min(1, t / 0.34)) ** 2;
    d[i] = thump * 0.9 + rush[i] * swell * 1.6;
  }
  bubble(d, rate, 0.005, 290, 0.07, 0.45);
  for (let i = 0; i < 200 && i < n; i += 1) d[n - 1 - i] *= i / 200;
  return level(d, 0.8);
}

/**
 * The burst of the glob, 0.5 s: a wet slap (dull noise gone in a tenth of a second) with a low thud
 * under it, and thick drops falling after — three small dull pats. Nothing of fire in it: tar by
 * itself does not burn where the game has a catapult to light it.
 */
export function tarSplash(rate: number): Float32Array {
  const n = Math.floor(0.5 * rate);
  const d = new Float32Array(n);
  const next = sequence(23);
  const slap = dullNoise(n, 0.82, next);
  const ooze = dullNoise(n, 0.95, next);
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / rate;
    phase += (2 * Math.PI * (60 + 60 * Math.exp(-t * 20))) / rate;
    const thud = Math.sin(phase) * Math.exp(-t * 16);
    d[i] = slap[i] * Math.exp(-t * 28) * 2.4 + thud * 0.8 + ooze[i] * Math.exp(-t * 9) * 1.2;
  }
  // The drops that fall after.
  for (const [at, hz, loud] of [[0.16, 150, 0.22], [0.25, 120, 0.18], [0.36, 135, 0.12]] as const) bubble(d, rate, at, hz, 0.05, loud);
  for (let i = 0; i < 300 && i < n; i += 1) d[n - 1 - i] *= i / 300;
  return level(d, 0.8);
}

/**
 * Tar at work, a loop of 3.2 s with no seam: a low rumble that slowly breathes and thick bubbles
 * bursting in it every quarter of a second or so, each at its own pitch between about 90 and 210 Hz.
 * No crackle of fire. What falls past the end of the loop is laid at its start.
 */
export function tarBurn(rate: number): Float32Array {
  const sec = 3.2;
  const n = Math.floor(sec * rate), lap = Math.floor(0.25 * rate);
  const next = sequence(37);
  const long = dullNoise(n + lap, 0.985, next);
  const d = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    // The end of the rumble runs into its beginning.
    const k = i < lap ? i / lap : 1;
    const rumble = long[i] * k + (i < lap ? long[n + i] * (1 - k) : 0);
    const breath = 0.75 + 0.25 * Math.sin((2 * Math.PI * i) / n) * Math.sin((6 * Math.PI * i) / n + 1);
    d[i] = rumble * breath * 5;
  }
  for (let b = 0; b < 13; b += 1) bubble(d, rate, ((b + next() * 0.7) / 13) * sec, 90 + next() * 120, 0.07 + next() * 0.07, 0.3 + next() * 0.3);
  return level(d, 0.6);
}

/**
 * A stone of fire leaves the catapult, 0.7 s: the thump of the arm (a low tone falling from about 120
 * to 55 Hz), then a rushing roar of flame that swells for a fifth of a second and trails away, with
 * small crackles in it.
 */
export function fireStone(rate: number): Float32Array {
  const n = Math.floor(0.7 * rate);
  const d = new Float32Array(n);
  const next = sequence(51);
  const roar = dullNoise(n, 0.72, next);
  const air = dullNoise(n, 0.4, next);
  let phase = 0, snap = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / rate;
    phase += (2 * Math.PI * (55 + 65 * Math.exp(-t * 12))) / rate;
    const thump = Math.sin(phase) * Math.min(1, t / 0.005) * Math.exp(-t * 10);
    const swell = Math.min(1, t / 0.2) * Math.exp(-Math.max(0, t - 0.2) * 5.5);
    // The flame flutters as it flies.
    const flutter = 0.7 + 0.3 * Math.sin(2 * Math.PI * 23 * t);
    if (t > 0.06 && next() < 40 / rate) snap = (next() * 2 - 1) * swell * 1.6;
    snap *= 0.7;
    d[i] = thump * 0.9 + roar[i] * swell * flutter * 2.2 + air[i] * swell * 0.35 + snap;
  }
  for (let i = 0; i < 400 && i < n; i += 1) d[n - 1 - i] *= i / 400;
  return level(d, 0.8);
}

/**
 * The tarred catch fire, 0.55 s: a soft, deep "whoomp" — a low tone that swells in a twentieth of a
 * second and falls from about 110 to 50 Hz, a breath of dull noise opening with it — and a short
 * crackle after.
 */
export function ignite(rate: number): Float32Array {
  const n = Math.floor(0.55 * rate);
  const d = new Float32Array(n);
  const next = sequence(67);
  const breath = dullNoise(n, 0.88, next);
  let phase = 0, snap = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / rate;
    phase += (2 * Math.PI * (50 + 60 * Math.exp(-t * 9))) / rate;
    const body = Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.05) * 9);
    if (t > 0.12 && next() < 45 / rate) snap = (next() * 2 - 1) * Math.exp(-(t - 0.12) * 7) * 1.2;
    snap *= 0.7;
    d[i] = Math.sin(phase) * body + breath[i] * body * 2 + snap;
  }
  for (let i = 0; i < 400 && i < n; i += 1) d[n - 1 - i] *= i / 400;
  return level(d, 0.8);
}

/** The sounds made here, by the key they are asked for under. */
export const SYNTH: Readonly<Record<string, (rate: number) => Float32Array>> = {
  'strike.tar.throw': tarThrow,
  'strike.tar.splash': tarSplash,
  'ambient.tar.burn': tarBurn,
  'strike.catapult.fire': fireStone,
  'strike.catapult.ignite': ignite,
};
