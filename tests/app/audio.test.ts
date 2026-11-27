import { describe, expect, it } from 'vitest';
import { GameAudio } from '../../src/app/audio';
import { GameStorage, META_KEY, type StorageLike } from '../../src/app/storage';

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
}

describe('the volumes of the game', () => {
  it('start at 60% for the music and 80% for the sounds', () => {
    const audio = new GameAudio(new GameStorage(memory()));
    expect([audio.music, audio.sfx, audio.muted]).toEqual([0.6, 0.8, false]);
  });

  it('are kept with the player\'s other settings and read back on the next visit', () => {
    const backend = memory();
    const a = new GameAudio(new GameStorage(backend));
    a.setVolume('music', 0.3);
    a.setVolume('sfx', 1.7);
    a.toggleMute();
    expect(JSON.parse(backend.data.get(META_KEY)!).settings).toMatchObject({ music: 0.3, sfx: 1, muted: true });
    const b = new GameAudio(new GameStorage(backend));
    expect([b.music, b.sfx, b.muted]).toEqual([0.3, 1, true]);
  });

  it('play on without storage, at the plain levels', () => {
    const audio = new GameAudio(new GameStorage(null));
    audio.setVolume('music', 0.2);
    expect(audio.music).toBe(0.2);
  });
});
