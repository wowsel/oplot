/**
 * What a player of the build before the loadouts has in his browser: a battle on day 3 and the meta
 * data with a record, written by that build. Every later build must read both as they are.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BATTLE_KEY, GameStorage, META_KEY, type StorageLike } from '../../src/app/storage';
import { CONTENT } from '../../src/content';

const file = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

function memory(initial: Record<string, string>): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, v); },
    removeItem: (k) => { data.delete(k); },
  };
}

describe('the saves of the build before the loadouts (f53b111)', () => {
  const backend = () => memory({ [BATTLE_KEY]: file('battle-f53b111.json'), [META_KEY]: file('meta-f53b111.json') });

  it('the battle is read as it was: the day, the gold, the buildings, the empty loadout', () => {
    const loaded = new GameStorage(backend()).loadBattle(CONTENT);
    expect(loaded.kind).toBe('ok');
    if (loaded.kind !== 'ok') return;
    expect(loaded.dev).toBe(false);
    expect(loaded.state.day).toBe(3);
    expect(loaded.state.phase).toBe('day');
    expect(loaded.state.gold).toBe(0);
    expect(Object.keys(loaded.state.buildings).sort()).toEqual(['BA1', 'BA2', 'BI1', 'BI2', 'T1', 'W1', 'castle']);
    expect(loaded.state.nightScores).toEqual([1000, 1000]);
    expect(loaded.state.loadout).toEqual({ perks: [], mutations: [] });
  });

  it('the record and the settings are in place', () => {
    const store = new GameStorage(backend());
    expect(store.record('greenford')).toBe(4321);
    expect(store.setting('tutorialDone')).toBe(true);
    expect(store.setting('quality')).toBe('full');
  });
});
