/** Version 2, the night before the owner plays it: the corners where two things of the game meet. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { deepminePack } from '../../src/content/variant-mods';
import {
  CASTLE_SPOT, KING_ID, applyCommand, blowDamage, createGame, createWorld, damageBuilding, damageUnit, defaultPost, digestOf, dist, drainEvents, endNight,
  fromSave, kingOf, loadoutProblem, maxHp, nightSchedule, soldierId, soldiersOf, spawnEnemy, startNight, step, toSave,
  type Content, type GameEvent, type GameState, type ModDef, type UnitState, type World,
} from '../../src/sim';

const HIT = { via: 'effect' } as const;
const WORLD = createWorld(CONTENT, 'greenford');
const game = (perks: string[], world: World = WORLD): GameState => {
  const s = createGame(world, { seed: 3, loadout: { perks, mutations: [] } });
  s.gold = 9999;
  return s;
};
const tell = (s: GameState, cmd: Parameters<typeof applyCommand>[2], world: World = WORLD): void => { expect(applyCommand(s, world, cmd)).toEqual({ ok: true }); };
function quiet(s: GameState, world: World = WORLD): GameState {
  startNight(s, world);
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  return s;
}
function post(s: GameState, kind: string, x: number, y: number, hp = 100000, world: World = WORLD): UnitState {
  const u = spawnEnemy(s, world, kind, 'west');
  Object.assign(u, { x, y, hp, maxHp: hp, speed: 0 });
  return u;
}
const steps = (s: GameState, n: number, world: World = WORLD): void => { for (let i = 0; i < n; i += 1) step(s, world); };
const kingAway = (s: GameState): void => { s.units = s.units.filter((u) => u.kind !== 'king'); s.king.onField = false; s.king.respawnTicks = null; };
const spotOf = (kind: string, n = 0): string => WORLD.land.spots.filter((x) => x.kind === kind)[n].id;

describe('«Ссуда» and an empty treasury', () => {
  // A castle that pays nothing: a test's own modifier, so that the morning finds less gold than the loan takes.
  const poor: ModDef = { id: 'poor', kind: 'mutation', stats: [{ stat: 'building.income', op: 'mul', value: 0 }] };
  const content: Content = { ...CONTENT, mods: { ...CONTENT.mods, poor } };
  const world = createWorld(content, 'greenford');

  it('takes what there is and never brings the gold below nothing', () => {
    for (const [have, left, taken] of [[5, 3, 2], [2, 0, 2], [1, 0, 1], [0, 0, 0]] as const) {
      const s = createGame(world, { seed: 3, loadout: { perks: ['loan'], mutations: ['poor'] } });
      quiet(s, world);
      s.gold = have;
      drainEvents(s);
      endNight(s, world);
      expect(s.gold, `${have}`).toBe(left);
      const told = drainEvents(s).filter((e) => e.type === 'income' && e.modId === 'loan').map((e) => (e.type === 'income' ? e.amount : 0));
      expect(told, `${have}`).toEqual(taken > 0 ? [-taken] : []);
    }
  });

  it('leaves a battle that can be saved and loaded on such a morning', () => {
    const s = createGame(world, { seed: 3, loadout: { perks: ['loan'], mutations: ['poor'] } });
    quiet(s, world);
    s.gold = 1;
    endNight(s, world);
    expect(fromSave(JSON.parse(JSON.stringify(toSave(s, world))), content)?.gold).toBe(0);
  });
});

describe('«Несокрушимый» with «Последний рубеж»', () => {
  it('stand in one loadout: of different groups', () => {
    expect(loadoutProblem(CONTENT, { perks: ['unbreakable', 'lastStand'], mutations: [] })).toBeNull();
  });

  it('each do their own: the king rises once, the castle is saved once, and the two strengths multiply', () => {
    const s = quiet(game(['unbreakable', 'lastStand']));
    const king = kingOf(s)!;
    const castle = s.buildings[CASTLE_SPOT];
    const m = post(s, 'marauder', 2, 2);
    const blade = CONTENT.units.king.attack;
    const plain = blowDamage(s, WORLD, king, blade, m);
    // The castle under half its health: the last stand's half more.
    castle.hp = Math.floor(maxHp(s, WORLD, castle) * 0.4);
    expect(blowDamage(s, WORLD, king, blade, m)).toBeCloseTo(plain * 1.5, 9);
    damageUnit(s, WORLD, KING_ID, 1e9, 'normal', HIT);
    expect(king.hp).toBe(Math.ceil(king.maxHp * 0.5));
    expect(blowDamage(s, WORLD, king, blade, m)).toBeCloseTo(plain * 1.5 * 2, 9);
    damageBuilding(s, WORLD, CASTLE_SPOT, 1e9, HIT);
    expect(castle.hp).toBe(1);
    steps(s, 100);
    expect(s.phase).toBe('night');
    expect(s.modState.unbreakable).toMatchObject({ usedOnDay: 1 });
    expect(s.modState.lastStand).toMatchObject({ usedDay: 1 });
    // Neither comes twice.
    damageUnit(s, WORLD, KING_ID, 1e9, 'normal', HIT);
    step(s, WORLD);
    expect(kingOf(s)).toBeUndefined();
    damageBuilding(s, WORLD, CASTLE_SPOT, 1e9, HIT);
    expect(castle.hp).toBe(0);
  });
});

describe('«Резерв» with the squads of «Армия»', () => {
  it('cannot stand with «Армия» in one loadout: both are the army\'s', () => {
    expect(loadoutProblem(CONTENT, { perks: ['army', 'reserve'], mutations: [] })).toMatch(/two perks of one group \(army\)/);
  });

  // The two can meet only in a content of the tests' own, where a perk of no group opens the squads.
  // And no early call: the night nobody comes to must last for the forty seconds of a return.
  const key: ModDef = { id: 'key', kind: 'perk', flags: ['unlock.knights', 'unlock.infiltrators'] };
  const content: Content = { ...CONTENT, combat: { ...CONTENT.combat, earlyCallSec: undefined }, mods: { ...CONTENT.mods, key } };
  const world = createWorld(content, 'greenford');
  type Leap = Extract<GameEvent, { type: 'unitLeapt' }>;

  it('brings a knight back beside his barracks, and he goes to the king by himself', () => {
    const home = spotOf('infantry');
    const s = game(['key', 'reserve'], world);
    tell(s, { type: 'build', spotId: home, variantId: 'knights' }, world);
    quiet(s, world);
    const id = soldierId(world, home, 0);
    damageUnit(s, world, id, 1e9, 'normal', HIT);
    steps(s, 1201, world);
    const back = s.units.find((u) => u.id === id)!;
    expect(back).toBeDefined();
    expect(back.hp).toBe(back.maxHp);
    expect(s.squads[home].mode).toBe('follow');
    const from = dist(back, kingOf(s)!);
    expect(s.phase).toBe('night');
    expect(dist(back, defaultPost(s, world, home))).toBeLessThan(2);
    steps(s, 60, world);
    expect(dist(back, kingOf(s)!)).toBeLessThan(Math.max(1.6, from - 1));
  });

  it('brings an infiltrator back, and he leaps as before', () => {
    const home = spotOf('archers');
    const s = game(['key', 'reserve'], world);
    tell(s, { type: 'build', spotId: home, variantId: 'infiltrators' }, world);
    quiet(s, world);
    kingAway(s);
    const id = soldierId(world, home, 0);
    damageUnit(s, world, id, 1e9, 'normal', HIT);
    steps(s, 1201, world);
    expect(s.phase).toBe('night');
    expect(s.units.find((u) => u.id === id)).toBeDefined();
    const at = s.squads[home].post;
    const m = post(s, 'marauder', at.x + 4, at.y, 100000, world);
    drainEvents(s);
    steps(s, 100, world);
    const leapt = drainEvents(s).filter((e): e is Leap => e.type === 'unitLeapt');
    expect(leapt.filter((e) => e.unitId === id).length).toBeGreaterThanOrEqual(1);
    expect(leapt.every((e) => e.targetId === m.id)).toBe(true);
    expect(m.hp).toBeLessThan(100000);
  });
});

describe('the deep mine\'s pack through the mine\'s life', () => {
  const hounds = (s: GameState) => nightSchedule(s, WORLD).filter((w) => w.bound);

  it('is one pack of the day\'s size whether the mine is new, raised a level, fell last night or is falling now', () => {
    const s = game(['farming']);
    tell(s, { type: 'build', spotId: 'R1', variantId: 'deepmine' });
    expect(hounds(s)).toMatchObject([{ gateId: 'west', units: [{ enemy: 'hound', count: deepminePack(1) }] }]);
    startNight(s, WORLD);
    const during = JSON.stringify(nightSchedule(s, WORLD));
    damageBuilding(s, WORLD, 'R1', 1e9, HIT);
    expect(JSON.stringify(nightSchedule(s, WORLD))).toBe(during);
    s.spawns = [];
    s.units = s.units.filter((u) => u.side !== 'enemy');
    endNight(s, WORLD);
    // The morning raised it again: it stands, counts its income anew, and draws tonight's pack.
    expect(s.buildings.R1).toMatchObject({ ruined: false, growth: 1 });
    expect(s.buildings.R1.hp).toBe(maxHp(s, WORLD, s.buildings.R1));
    expect(hounds(s)).toHaveLength(1);
    tell(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    tell(s, { type: 'upgrade', spotId: 'R1' });
    expect(hounds(s)).toMatchObject([{ units: [{ enemy: 'hound', count: deepminePack(2) }] }]);
    // Two deep mines: a pack each, by their own gates.
    tell(s, { type: 'build', spotId: 'R2', variantId: 'deepmine' });
    expect(hounds(s).map((w) => w.gateId)).toEqual(['west', 'east']);
  });

  it('is gone with a mine of another variant in its place, and a night with it plays to its end', () => {
    const s = game(['farming']);
    tell(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    expect(hounds(s)).toEqual([]);
    const d = game(['farming']);
    tell(d, { type: 'build', spotId: 'R1', variantId: 'deepmine' });
    startNight(d, WORLD);
    for (let i = 0; i < 9000 && d.phase === 'night'; i += 1) step(d, WORLD);
    expect(d.phase).not.toBe('night');
  });
});

describe('the tar tower when a wall beside it falls', () => {
  it('goes on burning those at the fallen wall, and stops when it falls itself', () => {
    const s = game(['fortifications']);
    // The tower nearest to a wall, and that wall.
    const walls = WORLD.land.spots.filter((x) => x.kind === 'wall'), towers = WORLD.land.spots.filter((x) => x.kind === 'tower');
    const mid = (x: { x: number; y: number; w?: number; h?: number }) => ({ x: x.x + (x.w ?? 1) / 2, y: x.y + (x.h ?? 1) / 2 });
    let best = { t: towers[0], w: walls[0], d: Infinity };
    for (const t of towers) for (const w of walls) { const d = dist(mid(t), mid(w)); if (d < best.d) best = { t, w, d }; }
    tell(s, { type: 'build', spotId: best.t.id, variantId: 'tartower' });
    tell(s, { type: 'build', spotId: best.w.id, variantId: 'wall' });
    quiet(s);
    kingAway(s);
    const t = mid(best.t);
    const m = post(s, 'marauder', t.x + 1.5, t.y);
    steps(s, 20);
    expect(m.effects.map((e) => e.kind).sort()).toEqual(['burn', 'slow']);
    damageBuilding(s, WORLD, best.w.id, 1e9, HIT);
    const hp = m.hp;
    steps(s, 60);
    expect(m.hp).toBeLessThan(hp);
    expect(m.effects.map((e) => e.kind).sort()).toEqual(['burn', 'slow']);
    damageBuilding(s, WORLD, best.t.id, 1e9, HIT);
    steps(s, 40);
    expect(m.effects).toEqual([]);
  });
});

describe('«Вихрь» and the volley', () => {
  it('cannot stand with the bow in one loadout: both are the king\'s', () => {
    expect(loadoutProblem(CONTENT, { perks: ['royalBow', 'whirlwind'], mutations: [] })).toMatch(/two perks of one group \(king\)/);
    expect(() => createGame(WORLD, { seed: 1, loadout: { perks: ['royalBow', 'whirlwind'], mutations: [] } })).toThrow(/one group/);
  });

  it('would count a volley\'s kills as it counts the rush\'s: in a content where the two may meet', () => {
    const content: Content = { ...CONTENT, mods: { ...CONTENT.mods, whirlwind: { ...CONTENT.mods.whirlwind, group: undefined } } };
    const world = createWorld(content, 'greenford');
    const s = quiet(game(['royalBow', 'whirlwind'], world), world);
    const king = kingOf(s)!;
    king.x = 13; king.y = 13;
    s.king.faceX = 1; s.king.faceY = 0;
    for (let i = 0; i < 3; i += 1) post(s, 'marauder', 16, 12.5 + i * 0.5, 1, world);
    tell(s, { type: 'ability' }, world);
    const wait = s.king.abilityCooldown;
    expect(wait).toBe(Math.round(10 * 30 * 0.6));
    drainEvents(s);
    steps(s, 30, world);
    expect(drainEvents(s).filter((e) => e.type === 'modTriggered' && e.modId === 'whirlwind')).toHaveLength(3);
    expect(s.king.abilityCooldown).toBe(wait - 30 - 3 * 30);
  });
});

describe('perks across a new battle and an old save', () => {
  it('begin every battle of the same loadout from the same cells, whatever the battle before it did', () => {
    const perks = ['banner', 'unbreakable', 'loan', 'masons'];
    const first = createGame(WORLD, { seed: 7, loadout: { perks, mutations: [] } });
    const fresh = digestOf(first);
    quiet(first);
    damageUnit(first, WORLD, KING_ID, 1e9, 'normal', HIT);
    damageBuilding(first, WORLD, CASTLE_SPOT, 10, HIT);
    endNight(first, WORLD);
    expect(first.modState.unbreakable).toMatchObject({ usedOnDay: 1 });
    // «Ещё раз»: the same seed and the same loadout.
    const again = createGame(WORLD, { seed: 7, loadout: { perks, mutations: [] } });
    expect(digestOf(again)).toBe(fresh);
    expect(again.modState).toEqual({ unbreakable: { usedOnDay: 0, usedTick: 0, blast: false }, masons: { struck: {} } });
    expect(again.gold).toBe(CONTENT.economy.startGold + 10);
  });

  it('load a save made before version 2 — an empty loadout, or none written at all — as a battle without perks', () => {
    const s = createGame(WORLD, { seed: 7 });
    s.gold = 999;
    tell(s, { type: 'build', spotId: spotOf('mill'), variantId: 'windmill' });
    tell(s, { type: 'build', spotId: spotOf('infantry'), variantId: 'spearmen' });
    const save = JSON.parse(JSON.stringify(toSave(s, WORLD))) as Record<string, unknown>;
    expect(save.loadout).toEqual({ perks: [], mutations: [] });
    const loaded = fromSave(save, CONTENT)!;
    expect(loaded.loadout).toEqual({ perks: [], mutations: [] });
    expect(loaded.modState).toEqual({});
    expect(soldiersOf(loaded, spotOf('infantry'))).toHaveLength(4);
    // A save with neither key: taken as the empty loadout.
    const { loadout: _l, modState: _m, ...bare } = save;
    const old = fromSave(bare, CONTENT)!;
    expect(old).not.toBeNull();
    expect(old.loadout).toEqual({ perks: [], mutations: [] });
    expect(digestOf(old)).toBe(digestOf(loaded));
    // A loadout that is there and is wrong is still refused.
    expect(fromSave({ ...save, loadout: { perks: ['nope'], mutations: [] } }, CONTENT)).toBeNull();
    expect(fromSave({ ...save, loadout: 5 }, CONTENT)).toBeNull();
  });
});
