/**
 * The light of the hour, as plain arithmetic: how the day turns to night through a dusk and back
 * through a sunrise, how a flame flickers, and when the pictures are too much for the machine.
 * Nothing here draws.
 */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export type Quality = 'full' | 'reduced';

/** The colours the whole scene is multiplied by. */
export const DAY_LIGHT: Rgb = { r: 255, g: 255, b: 255 };
export const NIGHT_LIGHT: Rgb = { r: 0x4c, g: 0x62, b: 0xc0 };
/** Half-way into the night the sky is a sunset; half-way out of it, a sunrise. */
export const DUSK_LIGHT: Rgb = { r: 0xf2, g: 0x9c, b: 0x74 };
export const DAWN_LIGHT: Rgb = { r: 0xff, g: 0xcd, b: 0x9a };

/** Seconds the dusk and the sunrise take. */
export const DUSK_SEC = 1.2;
export const DAWN_SEC = 1.7;
/** The share of the way into the night at which the warm colour is at its fullest. */
const TURN = 0.45;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const blend = (a: Rgb, b: Rgb, t: number): Rgb => ({ r: Math.round(mix(a.r, b.r, t)), g: Math.round(mix(a.g, b.g, t)), b: Math.round(mix(a.b, b.b, t)) });

/** One frame of the turn between day (0) and night (1): at an even pace, the dusk quicker than the sunrise. */
export function stepNight(n: number, toNight: boolean, dtSec: number): number {
  const dt = Math.max(0, dtSec);
  return toNight ? Math.min(1, n + dt / DUSK_SEC) : Math.max(0, n - dt / DAWN_SEC);
}

/** The colour of the light when the night is `n` of the way in, falling (`toNight`) or lifting. */
export function lightAt(n: number, toNight: boolean): Rgb {
  const k = Math.min(1, Math.max(0, n));
  const warm = toNight ? DUSK_LIGHT : DAWN_LIGHT;
  return k <= TURN ? blend(DAY_LIGHT, warm, k / TURN) : blend(warm, NIGHT_LIGHT, (k - TURN) / (1 - TURN));
}

/** How strongly the sunrise washes the scene with gold: nothing at night and by day, most in between. Nothing at dusk. */
export function sunrise(n: number, toNight: boolean): number {
  if (toNight) return 0;
  const k = Math.min(1, Math.max(0, n));
  return Math.sin(Math.PI * k) ** 2;
}

/** A flame's unsteady brightness at a moment (ms): around 1, never far from it; `seed` tells flames apart. */
export function flicker(ms: number, seed: number): number {
  const t = ms / 1000;
  // A slow breath under the quick trembling: a fire sinks and gathers, it does not only shiver.
  return 1 + 0.045 * Math.sin(t * 1.7 + seed * 1.3) + 0.05 * Math.sin(t * 11.3 + seed * 3.1)
    + 0.03 * Math.sin(t * 23.7 + seed * 7.3) + 0.02 * Math.sin(t * 5.1 + seed);
}

/** A frame slower than this is a bad one. */
export const SLOW_FRAME_MS = 30;
/** This long without a good stretch, and the pictures are made lighter. */
export const SLOW_FOR_MS = 2000;

/**
 * Watches the time of the frames. Says "too slow" once the average frame has been bad for a couple
 * of seconds on end. A pause or a hidden tab (a very long frame) is not a slow machine and starts
 * the count again.
 */
export class FrameWatch {
  private slowMs = 0;
  private avg = 16;

  /** Takes the time of one frame; true when the frames have been slow for long enough. */
  feed(dtMs: number): boolean {
    if (!(dtMs > 0) || dtMs > 500) {
      this.slowMs = 0;
      return false;
    }
    this.avg += (dtMs - this.avg) * 0.1;
    this.slowMs = this.avg > SLOW_FRAME_MS ? this.slowMs + dtMs : 0;
    return this.slowMs >= SLOW_FOR_MS;
  }

  reset(): void {
    this.slowMs = 0;
    this.avg = 16;
  }
}
