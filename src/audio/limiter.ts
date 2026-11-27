/**
 * How many sounds may start and sound at once. A fight of forty makes forty blows a second: heard
 * all together they are a roar that drowns the horn of the night. No more than three of one sound
 * start within 80 ms, no more than 24 sound at once; of a batch that does not fit, the quietest
 * (the farthest) are dropped first.
 */

export interface VoiceAsk {
  key: string;
  /** How loud it would sound, 0…1: by its distance from the middle of the screen. */
  gain: number;
  /** How long it sounds, in milliseconds. */
  ms: number;
}

export const SAME_SOUND_LIMIT = 3;
export const SAME_SOUND_WINDOW_MS = 80;
export const VOICE_LIMIT = 24;

export class VoiceLimiter {
  private readonly started = new Map<string, number[]>();
  /** When each of the sounding voices ends. */
  private ends: number[] = [];

  constructor(
    private readonly same = SAME_SOUND_LIMIT,
    private readonly windowMs = SAME_SOUND_WINDOW_MS,
    private readonly voices = VOICE_LIMIT,
  ) {}

  /** The asks that may sound now, loudest first. */
  admit<T extends VoiceAsk>(batch: readonly T[], now: number): T[] {
    this.ends = this.ends.filter((t) => t > now);
    const out: T[] = [];
    for (const ask of [...batch].sort((a, b) => b.gain - a.gain)) {
      if (this.ends.length >= this.voices) break;
      const times = (this.started.get(ask.key) ?? []).filter((t) => now - t < this.windowMs);
      if (times.length >= this.same) {
        this.started.set(ask.key, times);
        continue;
      }
      times.push(now);
      this.started.set(ask.key, times);
      this.ends.push(now + ask.ms);
      out.push(ask);
    }
    return out;
  }

  /** Voices sounding at the moment. */
  playing(now: number): number {
    return this.ends.filter((t) => t > now).length;
  }

  reset(): void {
    this.started.clear();
    this.ends = [];
  }
}
