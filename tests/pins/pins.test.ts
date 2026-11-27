/**
 * Plan 32, step 3a: the holding on a land that has `pinning`. An enemy that can strike, from where it
 * stands, a blade of a squad that holds a post is pinned by him: it stops, strikes him and walks
 * nowhere, while he lives and is near. The numbers are this file's own; no land of the game has the rule yet.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, KING_ID, applyCommand, createGame, createWorld, digestOf, drainEvents, kingOf, pointAt, soldiersOf, spawnEnemy, step,
  type Command, type Content, type GameEvent, type GameState, type LandDef, type UnitDef, type UnitState, type World,
} from '../../src/sim';

/** One road, east along the top, down the east side and back west to the castle; the barracks in the grass between. */
const ROAD: LandDef = {
  id: 'road',
  width: 16,
  height: 9,
  cells: [
    '................',
    '==============..',
    '.............=..',
    '.............=..',
    '.............=..',
    '..============..',
    '..=.............',
    '................',
    '................',
  ],
  castle: { x: 2, y: 7, w: 1, h: 1 },
  spots: [
    { id: 'A', kind: 'infantry', x: 4, y: 3 },
    { id: 'B', kind: 'infantry', x: 8, y: 3 },
    { id: 'S', kind: 'archers', x: 11, y: 3 },
  ],
  gates: [{ id: 'west', x: 0, y: 1, firstNight: 1 }],
  lanes: [{ gateId: 'west', points: [{ x: 0.5, y: 1.5 }, { x: 13.5, y: 1.5 }, { x: 13.5, y: 5.5 }, { x: 2.5, y: 5.5 }, { x: 2.5, y: 6.5 }] }],
  kingStart: { x: 4.5, y: 7.5 },
  nights: [[{ atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 1 }] }]],
  march: true,
  pinning: true,
};

/** A blade that stands: nobody brings him down, and he hurts nobody to speak of. */
const blade = (id: string, pins: number | undefined): UnitDef => ({
  id, side: 'ally', hp: 1e6, armor: 'light', speed: 2, radius: 0.28,
  attack: { damage: 0.001, damageType: 'normal', intervalSec: 1, range: 1.1 },
  ...(pins === undefined ? {} : { pins }),
});
const tough = (u: UnitDef): UnitDef => ({ ...u, hp: 1e6 });
const UNITS: Content['units'] = {
  ...CONTENT.units,
  one: blade('one', 1), two: blade('two', 2), dozen: blade('dozen', 12), none: blade('none', undefined),
  marauder: tough(CONTENT.units.marauder),
  hound: { ...tough(CONTENT.units.hound), pinReach: 0 },
  ram: { ...tough(CONTENT.units.ram), pinCost: 2 },
  chief: { ...tough(CONTENT.units.chief), pinCost: 3 },
  bat: { id: 'bat', side: 'enemy', behaviour: 'flyer', hp: 1e6, armor: 'light', speed: 2, radius: 0.2, attack: { damage: 1, damageType: 'normal', intervalSec: 1, range: 0.6 }, raid: { biteSec: 20, maxSec: 75, overWalls: 1 } },
};
const squadOf = (unit: string, size = 1) => ({ id: `${unit}${size > 1 ? size : ''}`, squad: { unit, size } });
const withRule = (combat: Partial<Content['combat']>, land: Partial<LandDef> = {}): Content => ({
  ...CONTENT,
  units: UNITS,
  combat: { ...CONTENT.combat, ...combat },
  buildings: { ...CONTENT.buildings, infantry: { ...CONTENT.buildings.infantry, variants: [squadOf('one'), squadOf('two'), squadOf('two', 2), squadOf('two', 6), squadOf('dozen'), squadOf('none')] } },
  lands: { road: { ...ROAD, ...land } },
});
const WORLD = createWorld(withRule({}), 'road');
const TRACK = WORLD.lanes.get('west')!.track;
/** Where the squads of these tests stand: on the road, six cells and nine cells along. */
const AT_A = 6, AT_B = 9.5;

function night(squads: Record<string, string>, world: World = WORLD): GameState {
  const s = createGame(world, { seed: 7 });
  s.gold = 999;
  const tell = (cmd: Command): void => { expect(applyCommand(s, world, cmd)).toEqual({ ok: true }); };
  for (const [spotId, variantId] of Object.entries(squads)) {
    tell({ type: 'build', spotId, variantId });
    const at = pointAt(TRACK, spotId === 'A' ? AT_A : AT_B);
    tell({ type: 'squadHold', squads: [spotId], x: at.x, y: at.y });
  }
  tell({ type: 'startNight' });
  s.spawns = [];
  s.events = [];
  // Each squad at its post when the night begins, the soldiers a little apart along the road.
  for (const spotId of Object.keys(squads)) for (const [i, u] of soldiersOf(s, spotId).entries()) { u.x = s.squads[spotId].post.x + i * 0.6; u.y = s.squads[spotId].post.y; }
  return s;
}
function foe(s: GameState, kind: string, progress = 0, world: World = WORLD): UnitState {
  const u = spawnEnemy(s, world, kind, 'west');
  const at = pointAt(TRACK, progress);
  Object.assign(u, { x: at.x, y: at.y });
  u.enemy!.progress = progress;
  u.enemy!.offset = 0;
  return u;
}
function run(s: GameState, seconds: number, world: World = WORLD): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && s.phase === 'night'; i += 1) { step(s, world); events.push(...drainEvents(s)); }
  return events;
}
const holder = (s: GameState, spotId: string, i = 0): UnitState => soldiersOf(s, spotId)[i];
const pinnedBy = (u: UnitState): number[] | undefined => u.enemy!.pinnedBy;
const along = (u: UnitState): number => u.enemy!.progress;
/** Seconds until the unit first strikes the castle. */
function arrival(s: GameState, u: UnitState, world: World = WORLD): number {
  for (let tick = 1; tick <= 200 * 30; tick += 1) {
    step(s, world);
    if (drainEvents(s).some((e) => e.type === 'unitAttacked' && e.unitId === u.id && e.spotId === CASTLE_SPOT)) return tick / 30;
  }
  throw new Error(`unit ${u.id} never struck the castle: ${u.x.toFixed(2)},${u.y.toFixed(2)}, ${along(u).toFixed(2)} along, pinned by ${pinnedBy(u)}`);
}

/** Seconds until the unit is twenty cells along its road: well past everybody, short of the castle and its crowd. */
function passage(s: GameState, u: UnitState, world: World = WORLD): number {
  for (let tick = 1; tick <= 200 * 30; tick += 1) {
    step(s, world);
    drainEvents(s);
    if (along(u) >= 20) return tick / 30;
  }
  throw new Error(`unit ${u.id} never got there: ${u.x.toFixed(2)},${u.y.toFixed(2)}, ${along(u).toFixed(2)} along, pinned by ${pinnedBy(u)}`);
}

describe('a blade at his post', () => {
  it('pins the first enemy that can strike him, and it stands and strikes him; the next walks by to the castle', () => {
    const s = night({ A: 'one' });
    const h = holder(s, 'A');
    const first = foe(s, 'marauder', 3), second = foe(s, 'marauder', 1);
    const events = run(s, 6);
    expect(pinnedBy(first)).toEqual([h.id]);
    expect(first.enemy!.targetUnit).toBe(h.id);
    expect(first.attacking).toBe(true);
    expect(events.some((e) => e.type === 'unitStruck' && e.unitId === first.id && e.targetIds.includes(h.id))).toBe(true);
    // Pinned where it could first reach him, not walked up to him.
    expect(Math.hypot(first.x - h.x, first.y - h.y) - 0.28).toBeGreaterThan(UNITS.marauder.attack.range - 0.15);
    const at = { x: first.x, y: first.y };
    run(s, 5);
    expect([first.x, first.y]).toEqual([at.x, at.y]);
    expect(pinnedBy(second)).toBeUndefined();
    expect(along(second)).toBeGreaterThan(AT_A + 3);
    expect(arrival(s, second)).toBeLessThan(40);
  });

  it('with two hands pins two, and the third walks by', () => {
    const s = night({ A: 'two' });
    const h = holder(s, 'A');
    const foes = [foe(s, 'marauder', 3.5), foe(s, 'marauder', 2.5), foe(s, 'marauder', 1.5)];
    run(s, 8);
    expect(foes.map(pinnedBy)).toEqual([[h.id], [h.id], undefined]);
    expect(along(foes[2])).toBeGreaterThan(AT_A + 1);
  });

  it('does not pin what does not pin: a blade with no hands, a squad that follows the king, and nobody on a land without the rule', () => {
    const idle = night({ A: 'none' });
    const a = foe(idle, 'marauder', 3);
    run(idle, 8);
    expect([pinnedBy(a), along(a) > AT_A + 2]).toEqual([undefined, true]);

    const following = night({ A: 'one' });
    following.squads.A.mode = 'follow';
    kingOf(following)!.x = holder(following, 'A').x; kingOf(following)!.y = holder(following, 'A').y;
    const b = foe(following, 'marauder', 3);
    run(following, 8);
    expect([pinnedBy(b), along(b) > AT_A + 2]).toEqual([undefined, true]);

    const plain = createWorld(withRule({}, { pinning: undefined }), 'road');
    const off = night({ A: 'one' }, plain);
    const c = foe(off, 'marauder', 3, plain);
    run(off, 8, plain);
    expect([pinnedBy(c), along(c) > AT_A + 2]).toEqual([undefined, true]);
    expect(JSON.stringify(off)).not.toContain('pin');
  });
});

describe('the heavy and the light', () => {
  it('a ram walks by one hand and stands before two; a chief walks by two and stands before three, hands summed over the blades', () => {
    const one = night({ A: 'one' });
    const passes = foe(one, 'ram', 3.5);
    run(one, 8);
    expect([pinnedBy(passes), along(passes) > AT_A + 1]).toEqual([undefined, true]);
    const two = night({ A: 'two' });
    const ram = foe(two, 'ram', 3.5);
    run(two, 6);
    expect(pinnedBy(ram)).toEqual([holder(two, 'A').id, holder(two, 'A').id]);

    const few = night({ A: 'two' });
    const by = foe(few, 'chief', 3);
    run(few, 8);
    expect([pinnedBy(by), along(by) > AT_A + 1]).toEqual([undefined, true]);
    const enough = night({ A: 'two2' });
    const chief = foe(enough, 'chief', 3);
    run(enough, 6);
    const [x, y] = soldiersOf(enough, 'A');
    expect(pinnedBy(chief)).toHaveLength(3);
    expect(new Set(pinnedBy(chief))).toEqual(new Set([x.id, y.id]));
  });

  it('a hound is pinned only when it has run into the blade, and one that flies never', () => {
    const s = night({ A: 'one' });
    const h = holder(s, 'A');
    // Half a cell off the road: within the hound's reach, not in its way.
    h.y += 0.7; s.squads.A.post.y += 0.7;
    const hound = foe(s, 'hound', 3);
    run(s, 4);
    expect([pinnedBy(hound), along(hound) > AT_A + 2]).toEqual([undefined, true]);
    const t = night({ A: 'one' });
    const second = foe(t, 'hound', 3);
    run(t, 4);
    expect(pinnedBy(second)).toEqual([holder(t, 'A').id]);

    const air = night({ A: 'dozen' });
    const bat = foe(air, 'bat', 3);
    run(air, 6);
    expect(pinnedBy(bat)).toBeUndefined();
  });
});

describe('letting go', () => {
  it('when the blade falls: the enemy is on its road again at once, from where it had got to, and nobody rescued it', () => {
    const s = night({ A: 'one' });
    const e = foe(s, 'marauder', 3);
    run(s, 4);
    const was = along(e);
    expect(pinnedBy(e)).toBeDefined();
    holder(s, 'A').hp = 0;
    const events = run(s, 1 / 30 * 2);
    expect([pinnedBy(e), e.enemy!.mode, e.enemy!.targetUnit]).toEqual([undefined, 'lane', null]);
    expect(along(e)).toBeGreaterThanOrEqual(was);
    expect(along(e) - was).toBeLessThan(0.3);
    const rest = run(s, 6);
    expect([...events, ...rest].some((x) => x.type === 'unitUnstuck')).toBe(false);
    expect(along(e)).toBeGreaterThan(was + 5);
  });

  it('when live hands drop below the cost: one of the two that held a chief falls, and both hands of the other are free', () => {
    const s = night({ A: 'two2' });
    const chief = foe(s, 'chief', 3);
    run(s, 6);
    // The chief takes three hands of the four.
    expect(pinnedBy(chief)).toHaveLength(3);
    const [x, y] = soldiersOf(s, 'A');
    const twice = pinnedBy(chief)!.filter((id) => id === x.id).length === 2 ? x : y, left = twice === x ? y : x;
    twice.hp = 0;
    run(s, 0.1);
    expect([pinnedBy(chief), chief.enemy!.mode]).toEqual([undefined, 'lane']);
    // The one left has two free hands — too few for the chief, enough for two marauders.
    const pair = [foe(s, 'marauder', along(chief) - 1.5), foe(s, 'marauder', along(chief) - 2.5)];
    run(s, 4);
    expect(pinnedBy(chief)).toBeUndefined();
    expect(pair.map(pinnedBy)).toEqual([[left.id], [left.id]]);
    // And he stays with them: the chief walks on, and he does not go after it.
    run(s, 4);
    expect(pair.map(pinnedBy)).toEqual([[left.id], [left.id]]);
    expect(pair.some((e) => e.id === left.soldier!.targetUnit)).toBe(true);
  });

  it('when the enemy is thrown out of its reach, stunned or not; and the squad called away lets go too', () => {
    const s = night({ A: 'one' });
    const e = foe(s, 'marauder', 3);
    run(s, 4);
    expect(pinnedBy(e)).toBeDefined();
    e.x -= 3;
    e.effects.push({ kind: 'stun', ticksLeft: 90 });
    run(s, 0.1);
    expect([pinnedBy(e), e.enemy!.mode]).toEqual([undefined, 'lane']);

    const t = night({ A: 'one' });
    const f = foe(t, 'marauder', 3);
    run(t, 4);
    expect(pinnedBy(f)).toBeDefined();
    t.squads.A.mode = 'follow';
    run(t, 0.1);
    expect(pinnedBy(f)).toBeUndefined();
  });
});

describe('the rest of a hand and the limit of a hold', () => {
  const RESTED = createWorld(withRule({ pinRestSec: 5 }), 'road');
  it('a hand freed — its enemy dead, or its blade fallen and back — pins again only after the rest', () => {
    const s = night({ A: 'one' }, RESTED);
    const h = holder(s, 'A');
    const first = foe(s, 'marauder', 4, RESTED);
    run(s, 3, RESTED);
    expect(pinnedBy(first)).toEqual([h.id]);
    first.hp = 0;
    const second = foe(s, 'marauder', 4, RESTED);
    run(s, 3, RESTED);
    // Within the rest the second walks by him.
    expect(pinnedBy(second)).toBeUndefined();
    expect(along(second)).toBeGreaterThan(AT_A + 1);
    run(s, 3, RESTED);
    const third = foe(s, 'marauder', 4, RESTED);
    run(s, 3, RESTED);
    expect(pinnedBy(third)).toEqual([h.id]);
    // The blade falls and one with his number stands in his place at once, as the Reserve brings one back: the hand rests all the same.
    const back = { ...structuredClone(h), hp: h.maxHp };
    h.hp = 0;
    run(s, 1 / 30, RESTED);
    s.units.push(back);
    expect(pinnedBy(third)).toBeUndefined();
    third.hp = 0;
    const fourth = foe(s, 'marauder', 4, RESTED);
    run(s, 3, RESTED);
    expect(pinnedBy(fourth)).toBeUndefined();
    const fifth = foe(s, 'marauder', 3, RESTED);
    run(s, 4, RESTED);
    expect(pinnedBy(fifth)).toEqual([back.id]);
  });

  it('a hold lasts no longer than its limit: the enemy breaks free, walks by the next blade, and only then can be pinned again', () => {
    const world = createWorld(withRule({ pinMaxSec: 6, pinFreeSec: 4 }), 'road');
    const s = night({ A: 'one', B: 'one' }, world);
    const e = foe(s, 'marauder', 4.5, world);
    run(s, 1, world);
    expect(pinnedBy(e)).toEqual([holder(s, 'A').id]);
    run(s, 4, world);
    expect(pinnedBy(e)).toBeDefined();
    run(s, 2.2, world);
    expect([pinnedBy(e), e.enemy!.mode]).toEqual([undefined, 'lane']);
    // B is 3.5 cells on: the four seconds are not over when it passes him.
    run(s, 3.6, world);
    expect(pinnedBy(e)).toBeUndefined();
    expect(along(e)).toBeGreaterThan(AT_B + 0.5);
    // With a freedom of half a second the blade it broke from has it again before it has got out of his reach.
    const short = createWorld(withRule({ pinMaxSec: 6, pinFreeSec: 0.5 }), 'road');
    const t = night({ A: 'one' }, short);
    const f = foe(t, 'marauder', 4.5, short);
    run(t, 8, short);
    expect(pinnedBy(f)).toEqual([holder(t, 'A').id]);
    expect(f.enemy!.pinnedAt).toBeGreaterThan(6 * 30);
  });
});

describe('the road and the king', () => {
  it('free enemies walk through the pinned: past a road full of them one gets to the castle as fast as along an empty road', () => {
    const empty = night({});
    const alone = passage(empty, foe(empty, 'marauder', 0));
    // Six blades of two hands along the road, and a pack of fourteen on them.
    const s = night({ A: 'two6' });
    const crowd = Array.from({ length: 14 }, (_, i) => { const e = foe(s, 'marauder', 2 + i * 0.25); e.enemy!.offset = ((i % 5) - 2) * 0.4; return e; });
    run(s, 8);
    const held = (): number => crowd.filter((e) => pinnedBy(e) !== undefined).length;
    expect(held()).toBeGreaterThanOrEqual(9);
    const sec = passage(s, foe(s, 'marauder', 0));
    expect(held()).toBeGreaterThanOrEqual(9);
    expect(Math.abs(sec - alone) / alone).toBeLessThan(0.1);
    // The pinned still keep apart from each other.
    const pinned = crowd.filter((e) => pinnedBy(e) !== undefined);
    for (const [i, a] of pinned.entries()) for (const b of pinned.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.3);
  });

  it('a blow over an area takes the soldiers around the one struck and never the king', () => {
    const s = night({ A: 'two2', S: 'bowmen' });
    const chief = foe(s, 'chief', 4);
    const king = kingOf(s)!;
    const [x, y] = soldiersOf(s, 'A');
    y.x = x.x + 0.5;
    run(s, 0.5);
    expect(pinnedBy(chief)).toHaveLength(3);
    const bowman = soldiersOf(s, 'S')[0];
    Object.assign(bowman, { x: x.x, y: x.y + 0.6 });
    const hp = king.hp;
    let struck = new Set<number>();
    for (let i = 0; i < 150; i += 1) {
      Object.assign(king, { x: x.x + 0.3, y: x.y - 0.5 });
      step(s, WORLD);
      for (const e of drainEvents(s)) if (e.type === 'unitStruck' && e.unitId === chief.id) struck = new Set([...struck, ...e.targetIds]);
    }
    expect(struck.has(x.id) && struck.has(y.id)).toBe(true);
    expect(struck.has(KING_ID)).toBe(false);
    expect(king.hp).toBe(hp);
  });

  it('with no soldier on the land a battle goes step for step as without the rule', () => {
    const plain = createWorld(withRule({}, { pinning: undefined }), 'road');
    const a = night({}), b = night({}, plain);
    for (const kind of ['marauder', 'hound', 'ram', 'chief']) { foe(a, kind, 1); foe(b, kind, 1, plain); }
    for (let i = 0; i < 20 * 30; i += 1) { step(a, WORLD); step(b, plain); }
    expect(digestOf(a)).toBe(digestOf(b));
  });
});

describe('the owner\'s game of 2026-10-08', () => {
  /** The same land with other numbers; the squads of `night` stand on its road as on the first. */
  const worldOf = (units: Partial<Content['units']>, combat: Partial<Content['combat']> = {}): World => {
    const c = withRule(combat);
    return createWorld({ ...c, units: { ...c.units, ...units } as Content['units'] }, 'road');
  };
  /** The squad and its post, this many cells south of the road. */
  const aside = (s: GameState, spotId: string, by: number): void => {
    s.squads[spotId].post.y += by;
    for (const u of soldiersOf(s, spotId)) u.y += by;
  };
  const off = (s: GameState, spotId: string): number => Math.max(...soldiersOf(s, spotId).map((u) => Math.hypot(u.x - s.squads[spotId].post.x, u.y - s.squads[spotId].post.y)));

  it('an enemy pinned from further than it reaches steps up to the blade and strikes him: it does not stand out its hold doing nothing', () => {
    const world = worldOf({ marauder: { ...UNITS.marauder, pinReach: 1.5 } }, { holdLeash: 0.2 });
    const s = night({ A: 'one' }, world);
    // 1.4 cells off the road: further than the marauder strikes (0.7), nearer than it is pinned from.
    aside(s, 'A', 1.4);
    const m = foe(s, 'marauder', 3, world);
    const events = run(s, 6, world);
    const h = holder(s, 'A');
    expect(pinnedBy(m)).toEqual([h.id]);
    expect(events.some((e) => e.type === 'unitStruck' && e.unitId === m.id && e.targetIds.includes(h.id))).toBe(true);
    // And the blade did not go out to it.
    expect(off(s, 'A')).toBeLessThan(0.5);
  });

  it('one that cannot get to the blade that holds it — the places around him are taken — breaks free and walks on, and does not stand out its hold behind the others', () => {
    /** The longest any enemy stood pinned without striking, in steps. */
    const longest = (combat: Partial<Content['combat']>): number => {
      const world = worldOf({ marauder: { ...UNITS.marauder, pinReach: 1.5 } }, combat);
      const s = night({ A: 'dozen' }, world);
      const pack = Array.from({ length: 10 }, (_, i) => foe(s, 'marauder', 2 + i * 0.25, world));
      const idle = new Map<number, number>();
      let most = 0;
      for (let i = 0; i < 10 * 30; i += 1) {
        step(s, world);
        for (const u of pack) {
          const n = pinnedBy(u) !== undefined && !u.attacking ? (idle.get(u.id) ?? 0) + 1 : 0;
          idle.set(u.id, n);
          most = Math.max(most, n);
        }
      }
      return most;
    };
    expect(longest({ pinIdleSec: 2, pinFreeSec: 3 })).toBeLessThanOrEqual(61);
    expect(longest({})).toBeGreaterThan(150);
  });

  it('a hound is pinned only by the kinds named for it, and runs past the others it runs into', () => {
    const world = worldOf({ hound: { ...UNITS.hound, pinOnlyBy: ['one'] } });
    const past = night({ A: 'two' }, world);
    const first = foe(past, 'hound', 3, world);
    run(past, 4, world);
    expect([pinnedBy(first), along(first) > AT_A + 2]).toEqual([undefined, true]);
    const held = night({ A: 'one' }, world);
    const second = foe(held, 'hound', 3, world);
    run(held, 4, world);
    expect(pinnedBy(second)).toEqual([holder(held, 'A').id]);
  });

  it('a squad told to hold keeps to its post: it does not go out to an enemy that passes two cells away, and with no such number goes as before', () => {
    const far = (world: World): number => {
      const s = night({ A: 'none' }, world);
      aside(s, 'A', 2);
      foe(s, 'marauder', 2, world);
      let most = 0;
      for (let i = 0; i < 6 * 30; i += 1) { step(s, world); most = Math.max(most, off(s, 'A')); }
      return most;
    };
    // His place in the squad is half a cell from the post: that far he walks in any case.
    expect(far(worldOf({}, { holdLeash: 0.5 }))).toBeLessThan(0.55);
    expect(far(worldOf({}))).toBeGreaterThan(2);
  });

  it('and takes the enemy he can strike without stepping further from the post than that, stepping no further', () => {
    const world = worldOf({}, { holdLeash: 1 });
    const s = night({ A: 'none' }, world);
    aside(s, 'A', 2);
    const m = foe(s, 'marauder', 2, world);
    let most = 0, struck = false;
    for (let i = 0; i < 8 * 30; i += 1) {
      step(s, world);
      most = Math.max(most, off(s, 'A'));
      struck ||= drainEvents(s).some((e) => e.type === 'unitStruck' && e.unitId === holder(s, 'A').id && e.targetIds.includes(m.id));
    }
    expect([struck, most <= 1.001]).toEqual([true, true]);
  });
});
