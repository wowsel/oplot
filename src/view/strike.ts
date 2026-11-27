/**
 * The timing of a blow or a shot drawn from a sheet of frames. The blow must land on the step the
 * simulation deals it: the sheet starts as the unit's wait for its next blow runs out, early enough
 * that its frame of the blow comes on that step. A blow that came without warning jumps straight to
 * that frame. A sheet longer than the time between blows is played faster.
 */
import { TICKS_PER_SECOND } from '../sim';

export const STEP_MS = 1000 / TICKS_PER_SECOND;
/** Of the time between two blows, the sheet may take at most this share. */
const MAX_SHARE = 0.9;

export interface StrikeSheet {
  frames: number;
  fps: number;
  /** The frame on which the blow lands, or the shot leaves. */
  hit: number;
}

export interface Pace {
  frames: number;
  fps: number;
  durationMs: number;
  hitMs: number;
}

export function paceOf(sheet: StrikeSheet, intervalMs: number): Pace {
  let fps = sheet.fps;
  let durationMs = (sheet.frames / fps) * 1000;
  const most = MAX_SHARE * intervalMs;
  if (durationMs > most && most > 0) {
    durationMs = most;
    fps = sheet.frames / (most / 1000);
  }
  return { frames: sheet.frames, fps, durationMs, hitMs: (sheet.hit / fps) * 1000 };
}

/**
 * How far into the sheet a unit is to be shown now, judged by its state: null while it is not yet
 * time. `cooldown` is in steps of the simulation.
 */
export function startOnState(u: { attacking: boolean; cooldown: number }, pace: Pace): number | null {
  if (!u.attacking) return null;
  const toBlow = u.cooldown * STEP_MS;
  if (toBlow <= 0 || toBlow > pace.hitMs) return null;
  return pace.hitMs - toBlow;
}

/** A blow dealt without warning: the sheet is shown from its frame of the blow. */
export const startOnEvent = (pace: Pace): number => pace.hitMs;

/** The frame shown `ms` into the sheet; null once it is played out. */
export function sheetFrame(pace: Pace, ms: number): number | null {
  if (ms >= pace.durationMs) return null;
  return Math.min(pace.frames - 1, Math.max(0, Math.floor((ms / 1000) * pace.fps + 1e-9)));
}
