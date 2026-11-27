import { describe, expect, it, vi } from 'vitest';
import { fetchArt } from '../../src/app/art';
import { NO_ART, artUrl, readArt } from '../../src/view/art';

const list = (extra: object = {}) => JSON.stringify({
  version: 1, cell: { w: 64, h: 48 }, density: 2, ground: { file: 'ground.png', w: 3328, h: 1440 },
  sprites: { 'unit.king': { file: 'sprites/unit.king.png', w: 111, h: 112, anchorX: 0.4, anchorY: 0.95 } }, ...extra,
});
const answer = (text: string, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 404, text: () => Promise.resolve(text) } as Response);
const quiet = () => vi.spyOn(console, 'warn').mockImplementation(() => {});

describe('fetching the list of the art', () => {
  it('reads the list and gives it a version made of its own contents', async () => {
    const a = await fetchArt('./assets/', { fetch: () => answer(list()) });
    const again = await fetchArt('./assets/', { fetch: () => answer(list()) });
    const other = await fetchArt('./assets/', { fetch: () => answer(list({ density: 3 })) });
    expect(a.sprites.has('unit.king')).toBe(true);
    expect(a.version).toMatch(/^1-[0-9a-z]+$/);
    expect(again.version).toBe(a.version);
    // A list that changed in any way names its pictures anew: the browser's cache does not serve the old ones.
    expect(other.version).not.toBe(a.version);
  });

  it('asks for the list at the address it was given', async () => {
    const seen: string[] = [];
    await fetchArt('./assets/', { fetch: (url) => { seen.push(String(url)); return answer(list()); } });
    expect(seen).toEqual(['./assets/manifest.json']);
  });

  it('falls back to stand-ins when the list does not come, is not there, or is not a list', async () => {
    const warn = quiet();
    expect(await fetchArt('./assets/', { fetch: () => Promise.reject(new Error('offline')) })).toEqual(NO_ART);
    expect(await fetchArt('./assets/', { fetch: () => answer('gone', false) })).toEqual(NO_ART);
    expect(await fetchArt('./assets/', { fetch: () => answer('<html>not json</html>') })).toEqual(NO_ART);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it('does not wait for ever: a list that hangs is given up on, and the request is called off', async () => {
    const warn = quiet();
    let aborted = false;
    const hang = (_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_ok, fail) => {
      init?.signal?.addEventListener('abort', () => { aborted = true; fail(new Error('aborted')); });
    });
    const t0 = Date.now();
    const art = await fetchArt('./assets/', { fetch: hang, timeoutMs: 40 });
    expect(art).toEqual(NO_ART);
    expect(aborted).toBe(true);
    expect(Date.now() - t0).toBeLessThan(1500);
    warn.mockRestore();
  });

  it('gives up on a list whose body hangs as well', async () => {
    const warn = quiet();
    const slowBody = () => Promise.resolve({ ok: true, status: 200, text: () => new Promise<string>(() => {}) } as Response);
    expect(await fetchArt('./assets/', { fetch: slowBody, timeoutMs: 40 })).toEqual(NO_ART);
    warn.mockRestore();
  });
});

describe('the address of a picture', () => {
  it('carries the version of the list, so that a repainted picture is asked for anew', () => {
    expect(artUrl('./assets/', 'sprites/unit.king.png', '1-abc')).toBe('./assets/sprites/unit.king.png?v=1-abc');
    expect(artUrl('https://x.example/a/', 'ground.webp', '2-z9')).toBe('https://x.example/a/ground.webp?v=2-z9');
  });

  it('is plain when the list has no version', () => {
    expect(artUrl('./assets/', 'ground.webp', '')).toBe('./assets/ground.webp');
    expect(readArt({ sprites: {} }).version).toBe('');
  });
});
