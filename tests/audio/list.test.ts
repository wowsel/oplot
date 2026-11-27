import { describe, expect, it } from 'vitest';
import { NO_SOUNDS, readAudioList } from '../../src/audio/list';

describe('the list of the sounds', () => {
  it('reads music and sounds as the art pipeline writes them', () => {
    const list = readAudioList({
      version: 1,
      music: {
        day: { file: 'music/day.mp3', loop: true, gain: 0.8, loopStart: 0.05, loopEnd: 92.3 },
        dawn: { file: 'music/dawn.mp3', loop: false },
      },
      sfx: { 'blade.hit': { files: ['sfx/blade-hit-1.mp3', 'sfx/blade-hit-2.mp3'], gain: 0.7 } },
    });
    expect(list.music.get('day')).toEqual({ file: 'music/day.mp3', loop: true, gain: 0.8, loopStart: 0.05, loopEnd: 92.3 });
    expect(list.music.get('dawn')).toEqual({ file: 'music/dawn.mp3', loop: false, gain: 1, loopStart: null, loopEnd: null });
    expect(list.sfx.get('blade.hit')).toEqual({ files: ['sfx/blade-hit-1.mp3', 'sfx/blade-hit-2.mp3'], gain: 0.7 });
  });

  it('is empty for the placeholder, and for anything that is not a list', () => {
    expect(readAudioList({ version: 1, music: {}, sfx: {} }).music.size).toBe(0);
    for (const raw of [null, 'x', 3, [], { music: 3 }]) {
      const list = readAudioList(raw);
      expect(list.music.size + list.sfx.size).toBe(0);
    }
    expect(NO_SOUNDS.sfx.size).toBe(0);
  });

  it('drops entries it cannot use, and keeps the rest', () => {
    const list = readAudioList({
      version: 1,
      music: {
        good: { file: 'music/a.mp3', loop: true },
        noFile: { loop: true },
        outside: { file: '../secret.mp3', loop: true },
        far: { file: 'https://elsewhere.example/a.mp3', loop: true },
        badLoop: { file: 'music/b.mp3', loop: true, loopStart: 5, loopEnd: 2 },
        badGain: { file: 'music/c.mp3', loop: true, gain: -1 },
      },
      sfx: { ok: { files: ['sfx/a.mp3'] }, none: { files: [] }, mixed: { files: ['sfx/b.mp3', 7, '/abs.mp3'] } },
    });
    expect([...list.music.keys()]).toEqual(['good', 'badLoop', 'badGain']);
    // A loop that makes no sense is played as a whole; a gain that makes no sense is the plain one.
    expect(list.music.get('badLoop')).toMatchObject({ loopStart: null, loopEnd: null });
    expect(list.music.get('badGain')?.gain).toBe(1);
    expect(list.sfx.get('ok')).toEqual({ files: ['sfx/a.mp3'], gain: 1 });
    expect(list.sfx.has('none')).toBe(false);
    expect(list.sfx.get('mixed')?.files).toEqual(['sfx/b.mp3']);
  });
});
