/**
 * The list of the sounds, `assets/audio/audio.json`, as the art pipeline writes it: the music by
 * key (a file, whether it loops and where), the sounds by key (one or more files to choose from).
 * Everything read is checked; what makes no sense is left out, and the game plays without it.
 */

export interface MusicEntry {
  file: string;
  loop: boolean;
  /** A correction of the loudness on top of the pipeline's own levelling; 1 by default. */
  gain: number;
  /** Where the loop runs, in seconds of the decoded sound; null for the whole of it. */
  loopStart: number | null;
  loopEnd: number | null;
}

export interface SfxEntry {
  files: string[];
  gain: number;
}

export interface AudioList {
  music: Map<string, MusicEntry>;
  sfx: Map<string, SfxEntry>;
}

export const NO_SOUNDS: AudioList = { music: new Map(), sfx: new Map() };

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** A path inside the folder of the sounds: no way out of it, no other site. */
const path = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && !v.startsWith('/') && !v.includes('..') && !v.includes(':') && !v.includes('\\');
const gainOf = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 4 ? v : 1);
const time = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

export function readAudioList(raw: unknown): AudioList {
  const list: AudioList = { music: new Map(), sfx: new Map() };
  if (!record(raw)) return list;
  if (record(raw.music)) {
    for (const [key, e] of Object.entries(raw.music)) {
      if (!record(e) || !path(e.file)) continue;
      const loop = e.loop === true;
      const fits = loop && time(e.loopStart) && time(e.loopEnd) && e.loopEnd > e.loopStart;
      list.music.set(key, {
        file: e.file, loop, gain: gainOf(e.gain),
        loopStart: fits ? (e.loopStart as number) : null, loopEnd: fits ? (e.loopEnd as number) : null,
      });
    }
  }
  if (record(raw.sfx)) {
    for (const [key, e] of Object.entries(raw.sfx)) {
      if (!record(e) || !Array.isArray(e.files)) continue;
      const files = e.files.filter(path);
      if (files.length > 0) list.sfx.set(key, { files, gain: gainOf(e.gain) });
    }
  }
  return list;
}
