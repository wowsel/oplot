import { describe, expect, it } from 'vitest';
import { FRESH, staleStores, storeName, strategyFor } from '../../src/sw/strategy.js';

const scope = 'https://oplot.example/game/';
const shell = ['', 'index.html', 'boot.js', 'assets/index-AbC123.js', 'assets/index-xYz9.css', 'manifest.webmanifest', 'icons/icon-192.png'];
const way = (path: string) => strategyFor(scope + path, scope, shell);

describe('how the service worker answers', () => {
  it('asks the network first for the page and the lists, which name everything else', () => {
    for (const p of ['', 'index.html', 'index.html?dev=1', 'assets/manifest.json', 'assets/audio/audio.json?x=1', 'manifest.webmanifest']) {
      expect(way(p), p).toBe('network-first');
    }
    expect(FRESH).toContain('assets/audio/audio.json');
  });

  it('serves the code of this build from its store', () => {
    expect(way('assets/index-AbC123.js')).toBe('cache-first');
    expect(way('icons/icon-192.png')).toBe('cache-first');
  });

  it('keeps pictures and sounds once they have been asked for, not before', () => {
    expect(way('assets/sprites/unit.king.png?v=1-abc')).toBe('cache-on-use');
    expect(way('assets/ground.webp?v=1-abc')).toBe('cache-on-use');
    expect(way('assets/audio/music/night.mp3?v=x')).toBe('cache-on-use');
  });

  it('leaves alone what is not the game\'s, and itself', () => {
    expect(strategyFor('https://elsewhere.example/a.js', scope, shell)).toBe('pass');
    expect(strategyFor('https://oplot.example/other/', scope, shell)).toBe('pass');
    expect(way('sw.js')).toBe('pass');
    expect(way('something-else.txt')).toBe('pass');
  });

  it('removes the stores of older builds and keeps its own', () => {
    expect(staleStores(['oplot-aaa', 'oplot-bbb', 'other'], 'bbb')).toEqual(['oplot-aaa']);
    expect(storeName('bbb')).toBe('oplot-bbb');
  });
});
