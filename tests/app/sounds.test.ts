import { describe, expect, it } from 'vitest';
import { BLEAT_EVERY_SEC, FRENZY_EVERY_SEC, HEAL_EVERY_SEC, SoundCues, blowOf, heard, type Ear } from '../../src/app/sounds';
import { pickSound } from '../../src/audio/engine';
import { readAudioList } from '../../src/audio/list';
import { MIX } from '../../src/audio/mix';
import { readFileSync } from 'node:fs';
import { CONTENT } from '../../src/content';
import { TICKS_PER_SECOND, createGame, createWorld, KING_ID, type GameEvent, type GameState, type UnitState } from '../../src/sim';

const world = createWorld(CONTENT, 'greenford');
/** A camera that shows the land at 10 points a cell, from its corner, on a screen 400 by 300. */
const ear: Ear = { toScreen: (x, y) => ({ x: x * 10, y: y * 10 }), width: 400, height: 300 };

function battle(): GameState {
  const state = createGame(world, { seed: 3 });
  return state;
}

function put(state: GameState, id: number, kind: string, x: number, y: number): void {
  const def = CONTENT.units[kind];
  state.units.push({ id, kind, side: def.side, x, y, hp: 10, maxHp: 10, speed: 1, damage: 1, cooldown: 0, attacking: false, effects: [], enemy: null, soldier: null } as UnitState);
}

const keys = (cues: { key: string }[]) => cues.map((c) => c.key);

describe('where a sound is heard', () => {
  it('is in the middle and full on the screen, to the side by where it is', () => {
    expect(heard(200, 150, 400, 300)).toEqual({ pan: 0, gain: 1 });
    expect(heard(0, 150, 400, 300)!.pan).toBeCloseTo(-0.7);
    expect(heard(400, 10, 400, 300)!.pan).toBeCloseTo(0.7);
  });

  it('is quieter outside the screen, and not heard at all far from it', () => {
    const near = heard(450, 150, 400, 300)!;
    const farther = heard(560, 150, 400, 300)!;
    expect(near.gain).toBeLessThan(1);
    expect(farther.gain).toBeLessThan(near.gain);
    expect(heard(400 + 400 * 0.75 + 1, 150, 400, 300)).toBeNull();
  });
});

describe('the sounds of the battle', () => {
  it('gives each kind its own blow', () => {
    expect(blowOf('marauder')).toBe('blade.hit');
    expect(blowOf('king')).toBe('blade.hit');
    expect(blowOf('hound')).toBe('bite');
    expect(blowOf('armored')).toBe('club.hit');
    expect(blowOf('chief')).toBe('club.hit');
    expect(blowOf('ram')).toBe('ram.hit');
  });

  it('turns blows, shots and landings into sounds where they happen', () => {
    const state = battle();
    put(state, 5, 'hound', 10, 10);
    put(state, -3, 'crossbowman', 5, 10);
    const s = new SoundCues();
    const cues = s.cues([
      { type: 'unitStruck', unitId: 5, targetIds: [-3] },
      { type: 'unitShot', unitId: -3, projectileId: 7, targetId: 5 },
      { type: 'projectileLanded', projectileId: 7, x: 10, y: 10, hitIds: [5] },
      { type: 'projectileLanded', projectileId: 8, x: 10, y: 10, hitIds: [] },
    ], state, world, ear);
    // Each in the voice of its kind, with the older sound to fall back to where the kind has none of its own.
    expect(keys(cues)).toEqual(['strike.hound', 'shoot.crossbowman', 'arrow.hit']);
    expect(cues.map((c) => c.or)).toEqual(['bite', 'bolt.loose', undefined]);
    expect(cues[0].pan).toBeCloseTo(((100 - 200) / 200) * 0.7);
    expect(cues.every((c) => c.vary)).toBe(true);
  });

  it('sounds a perk once a night, however often it works, and the king\'s return only for the king who rises', () => {
    const state = battle();
    const s = new SoundCues();
    const fired = (modId: string): GameEvent => ({ type: 'modTriggered', modId, x: 5, y: 5 });
    const first = s.cues([fired('whirlwind'), fired('whirlwind'), fired('unbreakable'), fired('lastStand')], state, world, ear);
    expect(keys(first)).toEqual(['squad.order', 'king.return', 'dawn.bell']);
    expect(keys(s.cues([fired('whirlwind'), fired('unbreakable')], state, world, ear))).toEqual([]);
    // The next night each is heard anew.
    const next = s.cues([{ type: 'nightStarted', day: 2 }, fired('whirlwind')], state, world, ear);
    expect(keys(next)).toEqual(['night.horn', 'squad.order']);
  });

  it('tells a stone from an arrow by the tower that shot it', () => {
    const state = battle();
    state.buildings.T1 = { ...structuredClone(state.buildings.castle), spotId: 'T1', kind: 'tower', variantId: 'catapult', level: 1 };
    const s = new SoundCues();
    const cues = s.cues([
      { type: 'buildingShot', spotId: 'T1', projectileId: 3, targetId: 9 },
      { type: 'projectileLanded', projectileId: 3, x: 4, y: 4, hitIds: [] },
    ], state, world, ear);
    expect(keys(cues)).toEqual(['stone.launch', 'stone.impact']);
  });

  it('hears an attack on a wall, on another building, and the ram, apart', () => {
    const state = battle();
    put(state, 4, 'marauder', 3, 3);
    put(state, 6, 'ram', 3, 4);
    state.buildings.W1 = { ...structuredClone(state.buildings.castle), spotId: 'W1', kind: 'wall', variantId: 'wall', level: 1 };
    const s = new SoundCues();
    expect(keys(s.cues([{ type: 'unitAttacked', unitId: 4, spotId: 'W1' }], state, world, ear))).toEqual(['wall.hit']);
    expect(keys(s.cues([{ type: 'unitAttacked', unitId: 4, spotId: 'castle' }], state, world, ear))).toEqual(['building.hit']);
    expect(keys(s.cues([{ type: 'unitAttacked', unitId: 6, spotId: 'castle' }], state, world, ear))).toEqual(['ram.hit']);
  });

  it('lets the great moments be heard wherever the camera is', () => {
    const state = battle();
    const far: Ear = { ...ear, toScreen: () => ({ x: 99_999, y: 99_999 }) };
    const s = new SoundCues();
    const cues = s.cues([
      { type: 'nightStarted', day: 1 },
      { type: 'kingFell', source: { via: 'attack' } },
      { type: 'buildingDestroyed', spotId: 'castle', source: { via: 'attack' } },
      { type: 'unitDied', unitId: 9, kind: 'marauder', x: 1, y: 1, source: { via: 'attack' } },
    ], state, world, far);
    expect(keys(cues)).toEqual(['night.horn', 'king.fall', 'building.fall']);
    expect(cues.find((c) => c.key === 'building.fall')!.gain).toBeGreaterThanOrEqual(0.5);
  });

  it('rings the gold of a morning once, and keeps the bell of the dawn from the end of a battle', () => {
    const state = battle();
    const s = new SoundCues();
    const morning: GameEvent[] = [
      { type: 'nightEnded', day: 1, score: 10, held: 10, kingFalls: 0, fallPenalty: 0, buildingsLost: 0, buildingPenalty: 0 },
      { type: 'income', spotId: 'F1', amount: 4 },
      { type: 'income', spotId: 'F2', amount: 4 },
      { type: 'dayStarted', day: 2 },
    ];
    expect(keys(s.cues(morning, state, world, ear))).toEqual(['dawn.bell', 'coin']);
    expect(keys(s.cues([{ type: 'nightEnded', day: 10, score: 1, held: 1, kingFalls: 0, fallPenalty: 0, buildingsLost: 0, buildingPenalty: 0 }, { type: 'battleEnded', result: 'won' }], state, world, ear))).toEqual([]);
  });

  it('tells the death of an enemy from that of one of ours, and keeps the king out of it', () => {
    const state = battle();
    const s = new SoundCues();
    const died = (kind: string): GameEvent => ({ type: 'unitDied', unitId: 1, kind, x: 2, y: 2, source: { via: 'attack' } });
    expect(keys(s.cues([died('marauder'), died('spearman'), died('king')], state, world, ear))).toEqual(['enemy.die', 'ally.die']);
  });

  it('plays the player\'s own deeds full, with the interface\'s sounds on their bus', () => {
    const state = battle();
    const s = new SoundCues();
    const far: Ear = { ...ear, toScreen: () => ({ x: -5000, y: 0 }) };
    const cues = s.cues([
      { type: 'built', spotId: 'T1' },
      { type: 'squadOrdered', spotId: 'BI1', mode: 'hold', x: 1, y: 1 },
      { type: 'abilityUsed', unitId: KING_ID, ability: 'rush', dirX: 1, dirY: 0 },
    ], state, world, far);
    expect(keys(cues)).toEqual(['build', 'squad.order', 'ability']);
    expect(cues[0].gain).toBe(1);
    expect(cues[1].bus).toBe('ui');
  });
});

describe('the voices of the kinds', () => {
  const list = readAudioList(JSON.parse(readFileSync('public/assets/audio/audio.json', 'utf8')));

  it('are the kind\'s own where the sounds have them, and the older sound where they have not', () => {
    const turns = new Map<string, number>();
    expect(pickSound(list, { key: 'strike.knight', or: 'blade.hit' }, turns)!.key).toBe('strike.knight');
    expect(pickSound(list, { key: 'strike.hound', or: 'bite' }, turns)!.key).toBe('bite');
    expect(pickSound(list, { key: 'strike.marauder', or: 'blade.hit' }, turns)!.key).toBe('blade.hit');
    expect(pickSound(list, { key: 'shoot.kingbow', or: 'arrow.loose' }, turns)!.key).toBe('shoot.kingbow');
    expect(pickSound(list, { key: 'nothing' }, turns)).toBeNull();
    expect(pickSound(list, { key: 'nothing', or: 'nothing.else' }, turns)).toBeNull();
  });

  it('take their takes in turn: three blows in a row are three takes', () => {
    const turns = new Map<string, number>();
    const files = [0, 1, 2, 3].map(() => pickSound(list, { key: 'strike.spearman', or: 'blade.hit' }, turns)!.file);
    expect(new Set(files.slice(0, 3)).size).toBe(3);
    expect(files[3]).toBe(files[0]);
    // The turns of one sound do not move another's.
    expect(pickSound(list, { key: 'sheep' }, turns)!.file).toBe(list.sfx.get('sheep')!.files[0]);
  });

  it('every sound of a kind in the list has three takes and a place in the mix', () => {
    const own = [...list.sfx.keys()].filter((k) => /^(strike|shoot)\./.test(k) || ['magebolt.hit', 'sheep', 'mage.lightning', 'mage.fireball', 'fireball.hit'].includes(k));
    expect(own.length).toBe(17);
    for (const k of own) {
      expect(list.sfx.get(k)!.files.length, k).toBe(3);
      expect(MIX[k], k).toBeGreaterThan(0);
      expect(MIX[k], k).toBeLessThan(1);
    }
  });

  it('the king with the bow shoots in the bow\'s voice; a mage\'s fireball is thrown and lands in its own, hit or miss; his lightning in its own', () => {
    const state = battle();
    put(state, KING_ID, 'king', 10, 10);
    put(state, -4, 'mage', 12, 10);
    const s = new SoundCues();
    const cues = s.cues([
      { type: 'unitShot', unitId: KING_ID, projectileId: 1, targetId: 5 },
      { type: 'unitShot', unitId: -4, projectileId: 2, targetId: 5, look: 'fireball' },
      { type: 'projectileLanded', projectileId: 2, x: 11, y: 10, hitIds: [] },
      { type: 'projectileLanded', projectileId: 1, x: 11, y: 10, hitIds: [5] },
      { type: 'unitChained', unitId: -4, hitIds: [5, 6] },
    ], state, world, ear);
    expect(cues.map((c) => [c.key, c.or])).toEqual([['shoot.kingbow', 'arrow.loose'], ['mage.fireball', 'shoot.mage'], ['fireball.hit', 'arrow.hit'], ['arrow.hit', undefined], ['mage.lightning', 'arrow.loose']]);
    for (const k of ['mage.fireball', 'fireball.hit', 'mage.lightning', 'strike.bat', 'bat.swarm', 'strike.berserker', 'berserker.frenzy']) expect(list.sfx.has(k), k).toBe(true);
  });

  it('a pack of those that fly is heard once as it comes; a bat bites in its own voice', () => {
    const state = battle();
    put(state, 7, 'bat', 10, 10);
    put(state, 8, 'bat', 10.5, 10);
    const s = new SoundCues();
    state.tick = 100;
    const cues = s.cues([
      { type: 'unitSpawned', unitId: 7, kind: 'bat', gateId: 'west' },
      { type: 'unitSpawned', unitId: 8, kind: 'bat', gateId: 'west' },
      { type: 'unitSpawned', unitId: 9, kind: 'marauder', gateId: 'west' },
      { type: 'unitAttacked', unitId: 7, spotId: 'castle', damage: 1 },
    ] as GameEvent[], state, world, ear);
    expect(cues.map((c) => c.key)).toEqual(['bat.swarm', 'strike.bat']);
  });

  it('the top of a frenzy is heard once for a squad, and not again for five seconds', () => {
    const state = battle();
    const top = world.content.units.berserker.attack.frenzy!.max;
    for (const id of [-5, -6]) {
      put(state, id, 'berserker', 10, 10);
      state.units.find((u) => u.id === id)!.soldier = { squad: 'BI1', slot: id === -5 ? 0 : 1, targetUnit: null, frenzy: top - 1 };
    }
    const s = new SoundCues();
    const keys = (): string[] => s.cues([], state, world, ear).map((c) => c.key);
    state.tick = 10;
    expect(keys()).toEqual([]);
    for (const u of state.units) if (u.soldier) u.soldier.frenzy = top;
    state.tick = 11;
    expect(keys()).toEqual(['berserker.frenzy']);
    // Fallen from the top and back on it within the while: silent.
    state.units.find((u) => u.id === -5)!.soldier!.frenzy = top - 1;
    state.tick = 40;
    expect(keys()).toEqual([]);
    state.units.find((u) => u.id === -5)!.soldier!.frenzy = top;
    state.tick = 60;
    expect(keys()).toEqual([]);
    state.units.find((u) => u.id === -5)!.soldier!.frenzy = top - 1;
    s.cues([], state, world, ear);
    state.units.find((u) => u.id === -5)!.soldier!.frenzy = top;
    state.tick = 11 + FRENZY_EVERY_SEC * TICKS_PER_SECOND;
    expect(keys()).toEqual(['berserker.frenzy']);
  });

  it('the mending of the clerics is heard once in a while however many mend, and a bleat no more than once a second', () => {
    const state = battle();
    put(state, -5, 'cleric', 10, 10);
    put(state, -6, 'cleric', 11, 10);
    put(state, -7, 'spearman', 12, 10);
    put(state, 9, 'marauder', 13, 10);
    put(state, 10, 'marauder', 14, 10);
    const s = new SoundCues();
    const heal = (by: number): GameEvent => ({ type: 'unitHealed', unitId: -7, amount: 5, source: { unitId: by, via: 'attack' } });
    state.tick = 100;
    let cues = s.cues([heal(-5), heal(-6), { type: 'unitSheeped', unitId: 9, ticks: 120 }, { type: 'unitSheeped', unitId: 10, ticks: 120 }], state, world, ear);
    expect(keys(cues)).toEqual(['strike.cleric', 'sheep']);
    // Heard where the cleric stands, not where the mended one does.
    expect(cues[0].pan).toBeCloseTo(((100 - 200) / 200) * 0.7);
    state.tick = 100 + HEAL_EVERY_SEC * TICKS_PER_SECOND - 1;
    expect(s.cues([heal(-5), { type: 'unitSheeped', unitId: 10, ticks: 120 }], state, world, ear)).toEqual([]);
    state.tick = 100 + HEAL_EVERY_SEC * TICKS_PER_SECOND;
    expect(keys(s.cues([heal(-6), { type: 'unitSheeped', unitId: 10, ticks: 120 }], state, world, ear))).toEqual(['strike.cleric']);
    state.tick = 100 + BLEAT_EVERY_SEC * TICKS_PER_SECOND;
    cues = s.cues([{ type: 'unitSheeped', unitId: 10, ticks: 120 }], state, world, ear);
    expect(keys(cues)).toEqual(['sheep']);
    // A new battle starts its clock anew: the first mending of it is heard.
    s.reset();
    state.tick = 3;
    expect(keys(s.cues([heal(-5)], state, world, ear))).toEqual(['strike.cleric']);
  });
});

describe('the tar towers heard', () => {
  /** A night with a tar tower on the land's first tower spot and one enemy alight by it. */
  function night(): { state: GameState; spot: { id: string; x: number; y: number } } {
    const state = battle();
    const spot = world.land.spots.find((s) => s.kind === 'tower')!;
    state.phase = 'night';
    state.buildings[spot.id] = { spotId: spot.id, kind: 'tower', variantId: 'tartower', level: 1, hp: 100, maxHp: 100 } as unknown as GameState['buildings'][string];
    put(state, 501, 'marauder', spot.x + 1, spot.y + 2);
    return { state, spot };
  }
  const light = (state: GameState, spotId: string): void => {
    state.units.find((u) => u.id === 501)!.effects.push({ kind: 'burn', ticksLeft: 999, dps: 1, damageType: 'normal', source: { spotId, via: 'effect' } } as UnitState['effects'][number]);
  };
  /** A camera with the tower in the middle of the screen. */
  const earAt = (spot: { x: number; y: number }): Ear => ({ toScreen: (x, y) => ({ x: 200 + (x - spot.x) * 10, y: 150 + (y - spot.y) * 10 }), width: 400, height: 300 });

  it('nobody alight: no throw, no bed', () => {
    const { state, spot } = night();
    const table = new SoundCues();
    for (let i = 0; i < 3 * TICKS_PER_SECOND; i += 1) {
      state.tick += 1;
      const r = table.tar(state, world, earAt(spot));
      expect(r.cues).toEqual([]);
      expect(r.bed.level).toBe(0);
    }
  });

  it('someone alight: a throw on the tower\'s beat, its burst a moment later, and the bed while he burns', () => {
    const { state, spot } = night();
    light(state, spot.id);
    const table = new SoundCues();
    const asked: { tick: number; key: string }[] = [];
    table.tar(state, world, earAt(spot));
    for (let i = 0; i < 6 * TICKS_PER_SECOND; i += 1) {
      state.tick += 1;
      const r = table.tar(state, world, earAt(spot));
      expect(r.bed.level).toBeGreaterThan(0);
      for (const c of r.cues) asked.push({ tick: state.tick, key: c.key });
    }
    const throws = asked.filter((a) => a.key === 'strike.tar.throw'), bursts = asked.filter((a) => a.key === 'strike.tar.splash');
    expect(throws.length).toBeGreaterThanOrEqual(4);
    expect(throws.length).toBeLessThanOrEqual(6);
    // Every burst follows its throw by the flight of the glob, and the throws keep one beat.
    const gaps = throws.slice(1).map((t, i) => t.tick - throws[i].tick);
    expect(new Set(gaps).size).toBe(1);
    for (const b of bursts) expect(throws.some((t) => b.tick > t.tick && b.tick - t.tick < gaps[0])).toBe(true);
    expect(bursts.length).toBeGreaterThanOrEqual(throws.length - 1);
    // He burns no more: the bed is silent, nothing more is thrown.
    state.units.find((u) => u.id === 501)!.effects = [];
    state.tick += 1;
    const after = table.tar(state, world, earAt(spot));
    expect(after.bed.level).toBe(0);
    expect(keys(after.cues).includes('strike.tar.throw')).toBe(false);
  });

  it('many towers alight have one bed between them, and it is no louder than one', () => {
    const { state, spot } = night();
    light(state, spot.id);
    const one = new SoundCues().tar(state, world, earAt(spot)).bed.level;
    for (const s of world.land.spots.filter((x) => x.kind === 'tower' && x.id !== spot.id)) {
      state.buildings[s.id] = { spotId: s.id, kind: 'tower', variantId: 'tartower', level: 1, hp: 100, maxHp: 100 } as unknown as GameState['buildings'][string];
      put(state, 600 + state.units.length, 'marauder', s.x, s.y + 1);
      state.units[state.units.length - 1].effects.push({ kind: 'burn', ticksLeft: 999, dps: 1, damageType: 'normal', source: { spotId: s.id, via: 'effect' } } as UnitState['effects'][number]);
    }
    const many = new SoundCues().tar(state, world, earAt(spot)).bed;
    expect(many.level).toBe(one);
    expect(many.level).toBeLessThanOrEqual(1);
  });

  it('by day nothing of it is heard', () => {
    const { state, spot } = night();
    light(state, spot.id);
    state.phase = 'day';
    const table = new SoundCues();
    for (let i = 0; i < 3 * TICKS_PER_SECOND; i += 1) {
      state.tick += 1;
      const r = table.tar(state, world, earAt(spot));
      expect(r.cues).toEqual([]);
      expect(r.bed.level).toBe(0);
    }
  });
});
