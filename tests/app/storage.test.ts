import { describe, expect, it } from 'vitest';
import { BATTLE_KEY, GameStorage, META_KEY, editSave, emptyMeta, parseMeta, recordKey, type StorageLike } from '../../src/app/storage';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, fromSave, toSave } from '../../src/sim';

/** The browser's storage, in memory. */
function memory(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, v); },
    removeItem: (k) => { data.delete(k); },
  };
}

const world = createWorld(CONTENT, 'greenford');
function battle() {
  const state = createGame(world, { seed: 5 });
  state.gold = 100;
  applyCommand(state, world, { type: 'build', spotId: 'BI1', variantId: 'spearmen' });
  applyCommand(state, world, { type: 'squadHold', squads: ['BI1'], x: 8.5, y: 7.5 });
  return state;
}

describe('the stored battle', () => {
  it('comes back as it was saved', () => {
    const store = new GameStorage(memory());
    const state = battle();
    expect(store.saveBattle(toSave(state, world), false)).toBe(true);
    const loaded = store.loadBattle(CONTENT);
    expect(loaded.kind).toBe('ok');
    if (loaded.kind !== 'ok') return;
    expect(loaded.dev).toBe(false);
    expect(loaded.state.gold).toBe(state.gold);
    expect(loaded.state.day).toBe(state.day);
    expect(Object.keys(loaded.state.buildings).sort()).toEqual(['BI1', 'castle']);
    expect(loaded.state.squads.BI1).toEqual(state.squads.BI1);
    expect(toSave(loaded.state, world)).toEqual(toSave(state, world));
  });

  it('remembers that the developer\'s tools touched it', () => {
    const store = new GameStorage(memory());
    store.saveBattle(toSave(battle(), world), true);
    const loaded = store.loadBattle(CONTENT);
    expect(loaded.kind === 'ok' && loaded.dev).toBe(true);
  });

  it('is nothing when nothing was saved', () => {
    expect(new GameStorage(memory()).loadBattle(CONTENT)).toEqual({ kind: 'none' });
  });

  it('is removed, and said to be broken, when it is not a battle', () => {
    const good = JSON.stringify({ version: 2, dev: false, save: toSave(battle(), world) });
    const bad = [
      'not json at all',
      '{}',
      'null',
      '[1,2,3]',
      JSON.stringify({ version: 3, dev: false, save: toSave(battle(), world) }),
      JSON.stringify({ version: 2, save: toSave(battle(), world) }),
      JSON.stringify({ version: 2, dev: false, save: { ...toSave(battle(), world), version: 1 } }),
      JSON.stringify({ version: 2, dev: false, save: { ...toSave(battle(), world), gold: -5 } }),
      JSON.stringify({ version: 2, dev: false, save: { ...toSave(battle(), world), landId: 'atlantis' } }),
      good.slice(0, good.length - 20),
    ];
    for (const text of bad) {
      const mem = memory({ [BATTLE_KEY]: text, [META_KEY]: '{"version":2,"records":{"greenford":777},"settings":{}}' });
      const store = new GameStorage(mem);
      expect(store.loadBattle(CONTENT), text.slice(0, 40)).toEqual({ kind: 'broken' });
      expect(mem.data.has(BATTLE_KEY)).toBe(false);
      // The records are a separate key and stay.
      expect(store.record('greenford')).toBe(777);
      expect(store.loadBattle(CONTENT)).toEqual({ kind: 'none' });
    }
  });

  it('is removed when the battle ends', () => {
    const mem = memory();
    const store = new GameStorage(mem);
    store.saveBattle(toSave(battle(), world), false);
    store.clearBattle();
    expect(mem.data.has(BATTLE_KEY)).toBe(false);
  });
});

describe('the level of a battle stored by the game with levels', () => {
  it('a battle stored before there were levels, or on the first level, is played on', () => {
    for (const extra of [{}, { difficulty: 'normal' }]) {
      const store = new GameStorage(memory({ [BATTLE_KEY]: JSON.stringify({ version: 2, dev: false, save: toSave(battle(), world), ...extra }) }));
      expect(store.loadBattle(CONTENT).kind).toBe('ok');
    }
  });

  it('a battle is written down without a level', () => {
    const mem = memory();
    new GameStorage(mem).saveBattle(toSave(battle(), world), false);
    expect(Object.hasOwn(JSON.parse(mem.data.get(BATTLE_KEY)!), 'difficulty')).toBe(false);
  });

  it('a battle on a level that is no more is removed as one of an earlier game — not played on the game\'s own data, and not called broken', () => {
    for (const level of ['hard', 'nightmare']) {
      const mem = memory({ [BATTLE_KEY]: JSON.stringify({ version: 2, dev: false, save: toSave(battle(), world), difficulty: level }) });
      expect(new GameStorage(mem).loadBattle(CONTENT), level).toEqual({ kind: 'outdated', gone: 'level' });
      expect(mem.data.has(BATTLE_KEY)).toBe(false);
    }
  });

  it('removes a battle of an earlier version of the game, and says that it was one', () => {
    const mem = memory({ [BATTLE_KEY]: JSON.stringify({ version: 1, dev: false, save: toSave(battle(), world) }) });
    expect(new GameStorage(mem).loadBattle(CONTENT)).toEqual({ kind: 'outdated' });
    expect(mem.data.has(BATTLE_KEY)).toBe(false);
  });

  it('makes the save broken when it names a level no game ever had', () => {
    for (const level of ['impossible', 'easy', 3, null, '']) {
      const mem = memory({ [BATTLE_KEY]: JSON.stringify({ version: 2, dev: false, save: toSave(battle(), world), difficulty: level }) });
      expect(new GameStorage(mem).loadBattle(CONTENT), String(level)).toEqual({ kind: 'broken' });
      expect(mem.data.has(BATTLE_KEY)).toBe(false);
    }
  });
});

describe('the land of the stored battle', () => {
  it('is read before the battle, for the scene to be set up on it', () => {
    const store = new GameStorage(memory());
    expect(store.savedLandId()).toBeNull();
    store.saveBattle(toSave(battle(), world), false);
    expect(store.savedLandId()).toBe('greenford');
    expect(new GameStorage(memory({ [BATTLE_KEY]: 'garbage' })).savedLandId()).toBeNull();
  });
});

describe('the summing up kept with the battle', () => {
  it('is stored with the battle and read back; a battle stored without it starts from nothing', () => {
    const backend = memory();
    const store = new GameStorage(backend);
    const save = toSave(battle(), world);
    const stats = { version: 1 as const, slain: 12, gold: 40, built: 3, upgraded: 1, kingFalls: 2, hardest: { night: 2, castleLeft: 0.41 } };
    expect(store.saveBattle(save, false, stats)).toBe(true);
    const back = store.loadBattle(CONTENT);
    expect(back.kind === 'ok' && back.stats).toEqual(stats);
    store.saveBattle(save, false);
    const old = store.loadBattle(CONTENT);
    expect(old.kind === 'ok' && old.stats.slain).toBe(0);
  });
});

describe('records', () => {
  it('keep the best score of a land', () => {
    const store = new GameStorage(memory());
    expect(store.record('greenford')).toBeNull();
    expect(store.offerRecord('greenford', 3000)).toBe(true);
    expect(store.offerRecord('greenford', 2000)).toBe(false);
    expect(store.offerRecord('greenford', 3000)).toBe(false);
    expect(store.record('greenford')).toBe(3000);
    expect(store.offerRecord('greenford', 3001)).toBe(true);
    expect(store.record('greenford')).toBe(3001);
    expect(store.record('elsewhere')).toBeNull();
  });

  it('do not count a battle with no score', () => {
    const store = new GameStorage(memory());
    expect(store.offerRecord('greenford', 0)).toBe(false);
    expect(store.record('greenford')).toBeNull();
  });

  it('are read from whatever makes sense in what was stored', () => {
    expect(parseMeta(null)).toEqual(emptyMeta());
    expect(parseMeta('garbage')).toEqual(emptyMeta());
    expect(parseMeta('[]')).toEqual(emptyMeta());
    expect(parseMeta('{"version":2,"records":{"greenford":1200.9,"x":-4,"y":"many","z":null},"settings":{"a":true,"b":{"c":1}}}'))
      .toEqual({ version: 2, records: { greenford: 1200 }, settings: { a: true }, opened: {} });
    expect(parseMeta('{"records":"none","settings":7}')).toEqual(emptyMeta());
  });

  it('are dropped when they were set under an earlier version of the game, and the settings are kept', () => {
    const mem = memory({ [META_KEY]: '{"version":1,"records":{"greenford":9741,"greenford:easy":800},"settings":{"quality":"reduced","tutorialDone":true,"difficulty":"easy"}}' });
    const store = new GameStorage(mem);
    expect(store.record('greenford')).toBeNull();
    expect(store.setting('quality')).toBe('reduced');
    expect(store.setting('tutorialDone')).toBe(true);
    // The first write stores the new version, without the old records.
    expect(store.offerRecord('greenford', 100)).toBe(true);
    expect(JSON.parse(mem.data.get(META_KEY)!)).toEqual({ version: 2, records: { greenford: 100 }, settings: { quality: 'reduced', tutorialDone: true, difficulty: 'easy' }, opened: {} });
    expect(parseMeta('{"records":{"greenford":5}}').records).toEqual({});
  });

  it('are not fooled by the names of built-in properties', () => {
    const store = new GameStorage(memory());
    expect(store.record('constructor')).toBeNull();
    expect(store.record('__proto__')).toBeNull();
  });
});

describe('settings', () => {
  it('are kept between visits, next to the records and apart from them', () => {
    const mem = memory();
    const store = new GameStorage(mem);
    expect(store.setting('quality')).toBeUndefined();
    store.offerRecord('greenford', 900);
    expect(store.setSetting('quality', 'reduced')).toBe(true);
    const again = new GameStorage(mem);
    expect(again.setting('quality')).toBe('reduced');
    expect(again.record('greenford')).toBe(900);
    again.setSetting('quality', 'full');
    expect(new GameStorage(mem).setting('quality')).toBe('full');
  });

  it('are not there in a browser without storage, and nothing breaks', () => {
    const store = new GameStorage(null);
    expect(store.setSetting('quality', 'reduced')).toBe(false);
    expect(store.setting('quality')).toBeUndefined();
    expect(store.setting('constructor')).toBeUndefined();
  });
});

describe('a browser without storage', () => {
  it('leaves the game without saves, and says so', () => {
    const store = new GameStorage(null);
    expect(store.available).toBe(false);
    expect(store.loadBattle(CONTENT)).toEqual({ kind: 'none' });
    expect(store.saveBattle(toSave(battle(), world), false)).toBe(false);
    expect(store.offerRecord('greenford', 100)).toBe(false);
    expect(store.record('greenford')).toBeNull();
    expect(() => store.clearBattle()).not.toThrow();
  });

  it('is noticed when a write is refused', () => {
    const mem = memory();
    mem.setItem = () => { throw new Error('quota'); };
    const store = new GameStorage(mem);
    expect(store.available).toBe(true);
    expect(store.saveBattle(toSave(battle(), world), false)).toBe(false);
    expect(store.available).toBe(false);
  });

  it('is noticed when a read throws', () => {
    const mem = memory();
    mem.getItem = () => { throw new Error('denied'); };
    const store = new GameStorage(mem);
    expect(store.loadBattle(CONTENT)).toEqual({ kind: 'none' });
    expect(store.loadMeta()).toEqual(emptyMeta());
    expect(store.available).toBe(false);
  });
});

describe('the developer\'s edit of a save', () => {
  it('moves the battle to another day with a score of zero for the nights not played', () => {
    const state = battle();
    const save = editSave(toSave(state, world), { day: 6 });
    expect(save.day).toBe(6);
    expect(save.nightScores).toEqual([0, 0, 0, 0, 0]);
    const loaded = fromSave(save, CONTENT);
    expect(loaded?.day).toBe(6);
    expect(loaded?.phase).toBe('day');
    expect(Object.keys(loaded!.buildings).sort()).toEqual(['BI1', 'castle']);
  });

  it('moves back as well, dropping the scores of the nights after', () => {
    const save = editSave({ ...toSave(battle(), world), day: 4, nightScores: [900, 800, 700] }, { day: 2 });
    expect(save.nightScores).toEqual([900]);
    expect(fromSave(save, CONTENT)?.day).toBe(2);
  });

  it('gives gold, and never less than none', () => {
    const save = toSave(battle(), world);
    expect(fromSave(editSave(save, { gold: save.gold + 50 }), CONTENT)?.gold).toBe(save.gold + 50);
    expect(editSave(save, { gold: -3 }).gold).toBe(0);
  });

  it('leaves the save it was given untouched', () => {
    const save = toSave(battle(), world);
    const copy = structuredClone(save);
    editSave(save, { day: 9, gold: 1 });
    expect(save).toEqual(copy);
  });

  it('cannot make a day the game does not have', () => {
    expect(fromSave(editSave(toSave(battle(), world), { day: CONTENT.economy.nights + 1 }), CONTENT)).toBeNull();
    expect(fromSave(editSave(toSave(battle(), world), { day: CONTENT.economy.nights }), CONTENT)?.day).toBe(CONTENT.economy.nights);
  });
});

describe('the last loadout', () => {
  it('is not there until one is chosen, and comes back as it was written', () => {
    const store = new GameStorage(memory());
    expect(store.lastLoadout()).toBeNull();
    expect(store.setLastLoadout({ perks: ['reserve'], mutations: [] })).toBe(true);
    expect(store.lastLoadout()).toEqual({ perks: ['reserve'], mutations: [] });
  });

  it('outlives a record and a setting written after it', () => {
    const store = new GameStorage(memory());
    store.setLastLoadout({ perks: ['royalBow', 'reserve'], mutations: ['x'] });
    expect(store.offerRecord('greenford', 500)).toBe(true);
    expect(store.setSetting('quality', 'full')).toBe(true);
    expect(store.lastLoadout()).toEqual({ perks: ['royalBow', 'reserve'], mutations: ['x'] });
    expect(store.record('greenford')).toBe(500);
  });

  it('is dropped when it is not a loadout, and the rest of the meta data stays', () => {
    const rest = { version: 2, records: { greenford: 7 }, settings: { quality: 'full' } };
    for (const bad of ['royalBow', { perks: [1, 2], mutations: [] }, { perks: Array.from({ length: 100 }, (_, i) => `p${i}`), mutations: [] },
      { perks: ['x'.repeat(41)], mutations: [] }, { perks: ['a'] }, null]) {
      const meta = parseMeta(JSON.stringify({ ...rest, lastLoadout: bad }));
      expect(meta.lastLoadout).toBeUndefined();
      expect(meta.records).toEqual({ greenford: 7 });
      expect(meta.settings).toEqual({ quality: 'full' });
    }
  });

  it('a battle with a loadout is stored and read back with it', () => {
    const store = new GameStorage(memory());
    const perk = Object.keys(CONTENT.mods)[0];
    const state = createGame(world, { seed: 5, loadout: { perks: [perk], mutations: [] } });
    expect(store.saveBattle(toSave(state, world), false)).toBe(true);
    const loaded = store.loadBattle(CONTENT);
    expect(loaded.kind === 'ok' && loaded.state.loadout).toEqual({ perks: [perk], mutations: [] });
  });
});

describe('the perks a record was set with', () => {
  it('are kept beside the record, replaced with it, and forgotten with a record that has none', async () => {
    const { GameStorage, parseMeta, META_VERSION } = await import('../../src/app/storage');
    const cells = new Map<string, string>();
    const store = { getItem: (k: string) => cells.get(k) ?? null, setItem: (k: string, v: string) => { cells.set(k, v); }, removeItem: (k: string) => { cells.delete(k); } };
    const s = new GameStorage(store as unknown as Storage);
    expect(s.recordPerks('greenford')).toBeNull();
    expect(s.offerRecord('greenford', 100, ['loan', 'banner'])).toBe(true);
    expect(s.recordPerks('greenford')).toEqual(['loan', 'banner']);
    expect(s.offerRecord('greenford', 50, ['masons'])).toBe(false);
    expect(s.recordPerks('greenford')).toEqual(['loan', 'banner']);
    expect(s.offerRecord('greenford', 200, [])).toBe(true);
    expect(s.recordPerks('greenford')).toEqual([]);
    expect(s.loadMeta().version).toBe(META_VERSION);
    // What is not a list of ids, or stands beside no record, is not read.
    const read = parseMeta(JSON.stringify({ version: META_VERSION, records: { a: 5 }, settings: {}, recordPerks: { a: 'x', b: ['loan'] } }));
    expect(read.recordPerks).toBeUndefined();
  });
});

describe('the mutations of a record', () => {
  it('are kept beside the record they set, and dropped by a record set without them', () => {
    const s = new GameStorage(memory());
    expect(s.offerRecord('greenford', 5000, ['loan'], ['horde', 'swift'])).toBe(true);
    expect(s.recordMutations('greenford')).toEqual(['horde', 'swift']);
    expect(s.offerRecord('greenford', 4000, ['loan'], [])).toBe(false);
    expect(s.recordMutations('greenford')).toEqual(['horde', 'swift']);
    expect(s.offerRecord('greenford', 6000, ['loan'], [])).toBe(true);
    expect(s.recordMutations('greenford')).toBeNull();
  });
  it('are read only beside a record that is there', () => {
    const read = parseMeta(JSON.stringify({ version: 2, records: { a: 5 }, settings: {}, recordMutations: { a: ['horde'], b: ['swift'], c: 'x' } }));
    expect(read.recordMutations).toEqual({ a: ['horde'] });
  });
  it('a record above what a lost battle can score proves a victory — but not one set with mutations', () => {
    const plain = new GameStorage(memory({ [META_KEY]: JSON.stringify({ version: 2, records: { greenford: 9500 }, settings: {} }) }));
    expect(plain.wonLands()).toEqual(['greenford']);
    const mutated = new GameStorage(memory({ [META_KEY]: JSON.stringify({ version: 2, records: { greenford: 9500 }, recordMutations: { greenford: ['horde'] }, settings: {} }) }));
    expect(mutated.wonLands()).toEqual([]);
  });
});
