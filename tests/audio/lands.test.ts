/** The themes of a land: played under `<theme>.<land>` where the list has one, fetched when a battle on the land begins. */
import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../src/audio/engine';
import { readAudioList } from '../../src/audio/list';

const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} });
const node = (extra: object = {}) => {
  const n: Record<string, unknown> = { connect: (to: unknown) => to, gain: param(), ...extra };
  return n;
};
/** As much of a context as the engine asks of one. */
const context = () => ({
  currentTime: 0,
  state: 'running',
  destination: node(),
  createGain: () => node(),
  createDynamicsCompressor: () => node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
  createWaveShaper: () => node(),
  createStereoPanner: () => node({ pan: param() }),
  createBufferSource: () => node({ start() {}, stop() {}, playbackRate: param() }),
  decodeAudioData: async (bytes: ArrayBuffer) => ({ duration: 60, bytes: bytes.byteLength }),
});

const LIST = readAudioList({
  music: {
    title: { file: 'music/title.mp3', loop: true }, day: { file: 'music/day.mp3', loop: true }, night: { file: 'music/night.mp3', loop: true },
    'night.late': { file: 'music/night.late.mp3', loop: true }, dawn: { file: 'music/dawn.mp3', loop: false },
    'day.stonepass': { file: 'music/day.stonepass.mp3', loop: true }, 'night.stonepass': { file: 'music/night.stonepass.mp3', loop: true },
    'day.serpentine': { file: 'music/day.serpentine.mp3', loop: true }, 'night.serpentine': { file: 'music/night.serpentine.mp3', loop: true },
  },
  sfx: { 'blade.hit': { files: ['sfx/blade-hit-1.mp3'] } },
});

function engine(broken: readonly string[] = []) {
  const asked: string[] = [];
  const e = new AudioEngine({
    context: context() as unknown as BaseAudioContext,
    base: '',
    fetch: (async (url: string) => {
      asked.push(url.split('?')[0]);
      const bad = broken.some((b) => url.includes(b));
      return { ok: !bad, status: bad ? 404 : 200, arrayBuffer: async () => new ArrayBuffer(8) };
    }) as unknown as typeof fetch,
  });
  e.setLands(['greenford', 'stonepass', 'serpentine']);
  e.useList(LIST, 'v');
  return { e, asked };
}
/** Frames until the theme asked for is the one playing, or a good many have gone by. */
async function play(e: AudioEngine, theme: string, land: string | null): Promise<string | null> {
  for (let i = 0; i < 20; i += 1) {
    e.music({ theme, ambience: null }, land);
    if (e.status().theme === theme) break;
    await new Promise((r) => setTimeout(r, 0));
  }
  return e.status().playing;
}

describe('the music of a land', () => {
  it('is not fetched with the game: only the sounds and what the lands themselves play are', () => {
    const { asked } = engine();
    expect(asked).toContain('music/title.mp3');
    expect(asked).toContain('sfx/blade-hit-1.mp3');
    expect(asked.filter((f) => f.startsWith('music/') && f !== 'music/title.mp3')).toEqual([]);
  });

  it('a battle on the first land fetches the themes of every land, and no other land\'s', async () => {
    const { e, asked } = engine();
    expect(await play(e, 'day', 'greenford')).toBe('day');
    expect(asked).toContain('music/day.mp3');
    expect(asked).toContain('music/night.mp3');
    expect(asked).toContain('music/night.late.mp3');
    expect(asked.filter((f) => /stonepass|serpentine/.test(f))).toEqual([]);
  });

  it('a battle on a land with themes of its own does not fetch the ones they stand in for', async () => {
    const { e, asked } = engine();
    expect(await play(e, 'day', 'stonepass')).toBe('day.stonepass');
    expect(asked).not.toContain('music/day.mp3');
    expect(asked).not.toContain('music/night.mp3');
    // What the land has none of its own for is fetched with its own.
    expect(asked).toContain('music/night.late.mp3');
  });

  it('is fetched when a battle on the land begins, the land\'s themes and no other land\'s', async () => {
    const { e, asked } = engine();
    expect(await play(e, 'day', 'stonepass')).toBe('day.stonepass');
    expect(asked).toContain('music/day.stonepass.mp3');
    expect(asked).toContain('music/night.stonepass.mp3');
    expect(asked.filter((f) => /serpentine/.test(f))).toEqual([]);
    // The game still hears the plain name: the director counts the plays of `day`.
    expect(e.status().theme).toBe('day');
  });

  it('falls back to the theme of every land: on the first land, for a theme the land has none of, and when the land\'s file did not come', async () => {
    const first = engine();
    expect(await play(first.e, 'day', 'greenford')).toBe('day');
    const late = engine();
    expect(await play(late.e, 'night.late', 'stonepass')).toBe('night.late');
    expect(await play(late.e, 'dawn', 'stonepass')).toBe('dawn');
    const broken = engine(['day.serpentine']);
    expect(await play(broken.e, 'day', 'serpentine')).toBe('day');
    expect(await play(broken.e, 'night', 'serpentine')).toBe('night.serpentine');
  });

  it('changes with the land even when the theme\'s name does not', async () => {
    const { e } = engine();
    expect(await play(e, 'day', 'stonepass')).toBe('day.stonepass');
    expect(await play(e, 'title', null)).toBe('title');
    expect(await play(e, 'day', 'serpentine')).toBe('day.serpentine');
    // Straight from one land to another, as the developer's tools may go.
    e.music({ theme: 'day', ambience: null }, 'stonepass');
    expect(await play(e, 'day', 'stonepass')).toBe('day.stonepass');
  });
});
