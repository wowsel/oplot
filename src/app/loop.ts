/**
 * The fixed step. The battle advances 30 times a second whatever the rate of frames; a frame asks
 * how many steps are due and how far the picture is between the last step and the next. The clock
 * of frames belongs to the scene: this is only the arithmetic.
 */
import { TICKS_PER_SECOND } from '../sim';

export const STEP_MS = 1000 / TICKS_PER_SECOND;
/**
 * A frame that fell behind makes at most this many steps (times the speed of play); the rest of the lag
 * is dropped. Eight steps are 267 ms: the battle keeps real time down to about four frames a second,
 * and a long stall — a tab left in the background, a debugger — costs one such frame, not a race after it.
 */
export const MAX_STEPS_PER_FRAME = 8;

export interface Advance {
  /** Steps to make on this frame. */
  steps: number;
  /** How far the picture is from the state before the latest step (0) to the state after it (1). */
  alpha: number;
}

export interface StepClock {
  /** `speed` plays the battle faster: 4 makes four times the steps, and allows four times as many per frame. */
  advance(dtMs: number, opts?: { paused?: boolean; speed?: number }): Advance;
  /** Forgets the time gathered so far: after a pause, a hidden tab, a new battle. */
  reset(): void;
}

export function createStepClock(): StepClock {
  let acc = 0;
  // Before the first step there is nothing to glide from: the picture shows the state as it is.
  let alpha = 1;
  return {
    advance(dtMs, opts = {}) {
      if (opts.paused) return { steps: 0, alpha };
      const speed = opts.speed ?? 1;
      const max = MAX_STEPS_PER_FRAME * Math.max(1, Math.round(speed));
      acc += Math.max(0, Number.isFinite(dtMs) ? dtMs : 0) * speed;
      let steps = Math.floor(acc / STEP_MS);
      if (steps > max) {
        steps = max;
        acc = 0;
      } else {
        acc -= steps * STEP_MS;
      }
      alpha = acc / STEP_MS;
      return { steps, alpha };
    },
    reset() {
      acc = 0;
      alpha = 1;
    },
  };
}

export interface FrameTimer {
  /** The time since the frame before, by the clock given; 0 on the first frame and on the first after a reset. */
  since(nowMs: number): number;
  reset(): void;
}

/**
 * The real time between frames. The scene's own figure is not it: the engine smooths it over ten
 * frames, cuts it to a sixtieth of a second for 120 frames after any long one and whenever the page is
 * not in focus, and a battle stepped by it runs in slow motion on a machine that draws slowly.
 */
export function createFrameTimer(): FrameTimer {
  let last: number | null = null;
  return {
    since(nowMs) {
      const dt = last === null ? 0 : Math.max(0, nowMs - last);
      last = nowMs;
      return dt;
    },
    reset() { last = null; },
  };
}
