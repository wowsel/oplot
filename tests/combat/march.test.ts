/**
 * Plan 25, the rule of the march: on a land that has it an enemy of any kind walks its road to the
 * castle and strikes the castle alone, and the two sides do not push each other.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, KING_ID, allowedVariants, applyCommand, createGame, createWorld, damageUnit, drainEvents, kingOf, pointAt, spawnEnemy, step,
  type Command, type Content, type GameEvent, type GameState, type LandDef, type UnitState, type World,
} from '../../src/sim';

/**
 * A road that goes east along the top, down the east side and back west to the castle, with a strip of
 * grass three cells wide between the two long stretches and the spots in its middle row.
 */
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
    { id: 'BI', kind: 'infantry', x: 4, y: 3 },
    { id: 'T', kind: 'tower', x: 7, y: 3 },
    { id: 'R', kind: 'mine', x: 10, y: 3 },
    { id: 'M', kind: 'mill', x: 6, y: 7 },
  ],
  gates: [{ id: 'west', x: 0, y: 1, firstNight: 1 }],
  lanes: [{ gateId: 'west', points: [{ x: 0.5, y: 1.5 }, { x: 13.5, y: 1.5 }, { x: 13.5, y: 5.5 }, { x: 2.5, y: 5.5 }, { x: 2.5, y: 6.5 }] }],
  kingStart: { x: 4.5, y: 7.5 },
  nights: [[
    { atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 6 }] },
    { atSec: 4, gateId: 'west', units: [{ enemy: 'hound', count: 4 }] },
    { atSec: 8, gateId: 'west', units: [{ enemy: 'ram', count: 1 }] },
  ]],
  march: true,
};
/** The road is 13 + 4 + 11 + 1 cells long. */
const LENGTH = 29;

/** Enemies too tough to be brought down on the way: these tests watch where they go, not how they die. */
const tough = (content: Content): Content => ({
  ...content,
  units: Object.fromEntries(Object.entries(content.units).map(([id, u]) => [id, u.side === 'enemy' ? { ...u, hp: 1e6 } : u])),
});
const GAME: Content = { ...tough(CONTENT), lands: { road: ROAD } };
const WORLD = createWorld(GAME, 'road');
/** The same land without the rule: what the rule is measured against. */
const PLAIN = createWorld({ ...GAME, lands: { road: { ...ROAD, march: undefined } } }, 'road');

function order(state: GameState, cmd: Command, world: World = WORLD): void {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: true });
}

/** A night to which nobody comes by the schedule, with these buildings standing. */
function night(spots: string[] = [], world: World = WORLD): GameState {
  const s = createGame(world, { seed: 7 });
  s.gold = 999;
  for (const entry of spots) {
    const [spotId, variantId] = entry.split(':');
    order(s, { type: 'build', spotId, variantId }, world);
  }
  order(s, { type: 'startNight' }, world);
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  s.events = [];
  return s;
}

function foe(state: GameState, kind: string, progress = 0, world: World = WORLD): UnitState {
  const u = spawnEnemy(state, world, kind, 'west');
  const at = pointAt(world.lanes.get('west')!.track, progress);
  u.x = at.x;
  u.y = at.y;
  u.enemy!.progress = progress;
  return u;
}

function run(state: GameState, seconds: number, world: World = WORLD): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && state.phase === 'night'; i += 1) {
    step(state, world);
    events.push(...drainEvents(state));
  }
  return events;
}

/** Seconds until the unit first strikes the castle. */
function arrival(state: GameState, u: UnitState, world: World = WORLD, limit = 120): { sec: number; events: GameEvent[] } {
  const events: GameEvent[] = [];
  for (let tick = 1; tick <= limit * 30; tick += 1) {
    step(state, world);
    const now = drainEvents(state);
    events.push(...now);
    if (now.some((e) => e.type === 'unitAttacked' && e.unitId === u.id && e.spotId === CASTLE_SPOT)) return { sec: tick / 30, events };
  }
  throw new Error(`unit ${u.id} never struck the castle: it stands at ${u.x.toFixed(2)},${u.y.toFixed(2)}, ${u.enemy!.progress.toFixed(2)} along`);
}

const attacked = (events: GameEvent[]): string[] => [...new Set(events.flatMap((e) => (e.type === 'unitAttacked' ? [e.spotId] : [])))];
/** Blows at people: the player's units strike with the same event, and those are not counted. */
const struck = (events: GameEvent[], state: GameState): number => {
  const own = new Set(state.units.filter((u) => u.side === 'ally').map((u) => u.id));
  return events.filter((e) => e.type === 'unitStruck' && !own.has(e.unitId)).length;
};
const king = (s: GameState): UnitState => kingOf(s)!;
const put = (u: UnitState, x: number, y: number): void => { u.x = x; u.y = y; };

describe('a lane without a wall', () => {
  it('has no wall, and no place along it where one stands', () => {
    const lane = WORLD.lanes.get('west')!;
    expect(lane.wall).toBeNull();
    expect(lane.wallAt).toBe(Infinity);
    expect(lane.track.length).toBe(LENGTH);
  });

  it('is walked to the castle on a land without the march too', () => {
    const s = night([], PLAIN);
    put(king(s), 14.5, 8.5);
    const u = foe(s, 'marauder', 0, PLAIN);
    expect(arrival(s, u, PLAIN).sec).toBeLessThan((LENGTH / 1.6) * 1.1);
  });
});

describe('on a land of the march', () => {
  it('a raider passes the buildings by its road and strikes the castle alone', () => {
    const s = night(['T:arrowtower', 'R:goldmine', 'BI:spearmen', 'M:windmill']);
    order(s, { type: 'squadHome', squads: ['BI'] });
    put(king(s), 14.5, 8.5);
    const u = foe(s, 'marauder');
    const { sec, events } = arrival(s, u);
    expect(attacked(events)).toEqual([CASTLE_SPOT]);
    expect(struck(events, s)).toBe(0);
    for (const spot of ['T', 'R', 'BI', 'M']) expect(s.buildings[spot].hp, spot).toBe(GAME.buildings[s.buildings[spot].kind].hp[0]);
    // 26 cells to within reach of the castle at 1.6 cells a second.
    expect(sec).toBeGreaterThan(((LENGTH - 3) / 1.6) * 0.95);
    expect(sec).toBeLessThan((LENGTH / 1.6) * 1.05);
    // Without the rule the same raider takes the mine beside its road.
    const plain = night(['R:goldmine'], PLAIN);
    put(king(plain), 14.5, 8.5);
    foe(plain, 'marauder', 0, PLAIN);
    expect(attacked(run(plain, 20, PLAIN))).toEqual(['R']);
  });

  it('a hound runs past the mines and the mills', () => {
    const s = night(['R:goldmine', 'M:windmill']);
    put(king(s), 14.5, 8.5);
    const u = foe(s, 'hound');
    const { events } = arrival(s, u);
    expect(attacked(events)).toEqual([CASTLE_SPOT]);
    expect(u.enemy!.targetUnit).toBeNull();
  });

  it('nobody turns on the king who stands in the road and strikes, nor on the one who hurt it', () => {
    const s = night();
    put(king(s), 6.5, 1.5);
    const raider = foe(s, 'marauder'), hound = foe(s, 'hound'), ram = foe(s, 'ram');
    damageUnit(s, WORLD, hound.id, 1, 'normal', { unitId: KING_ID, via: 'attack' });
    const events: GameEvent[] = [];
    for (let i = 0; i < 40 * 30; i += 1) {
      step(s, WORLD);
      events.push(...drainEvents(s));
      for (const u of [raider, hound, ram]) expect(u.enemy!.targetUnit, `${u.kind} at tick ${i}`).toBeNull();
    }
    expect(struck(events, s)).toBe(0);
    expect(king(s).hp).toBe(GAME.units.king.hp);
    // He did strike them as they went by.
    expect(events.some((e) => e.type === 'unitHit' && e.unitId === raider.id)).toBe(true);
    expect(attacked(events)).toEqual([CASTLE_SPOT]);
  });

  it('a shieldbearer\'s taunt draws nobody', () => {
    const s = night(['BI:shieldbearers']);
    order(s, { type: 'squadHold', squads: ['BI'], x: 8.5, y: 1.5 });
    put(king(s), 14.5, 8.5);
    run(s, 8);
    const u = foe(s, 'marauder');
    const { events } = arrival(s, u);
    expect(struck(events, s)).toBe(0);
    expect(attacked(events)).toEqual([CASTLE_SPOT]);
    for (const soldier of s.units.filter((x) => x.soldier !== null)) expect(soldier.hp).toBe(GAME.units.shieldbearer.hp);
  });

  it('the chief\'s blow over an area takes the castle and nobody who stands by it', () => {
    const s = night(['BI:spearmen']);
    order(s, { type: 'squadHold', squads: ['BI'], x: 2.5, y: 6.2 });
    put(king(s), 3.4, 6.5);
    run(s, 6);
    const chief = foe(s, 'chief', LENGTH - 4);
    const before = s.buildings[CASTLE_SPOT].hp;
    const events = run(s, 20);
    const blows = events.filter((e) => e.type === 'unitAttacked' && e.unitId === chief.id).length;
    expect(blows).toBeGreaterThan(3);
    // The castle takes what it takes from a chief with nobody about.
    const empty = night();
    put(king(empty), 14.5, 8.5);
    foe(empty, 'chief', LENGTH - 4);
    const alone = run(empty, 20);
    expect(alone.filter((e) => e.type === 'unitAttacked')).toHaveLength(blows);
    expect(before - s.buildings[CASTLE_SPOT].hp).toBe(before - empty.buildings[CASTLE_SPOT].hp);
    expect(before - s.buildings[CASTLE_SPOT].hp).toBeGreaterThan(0);
    expect(struck(events, s)).toBe(0);
    for (const u of s.units.filter((x) => x.side === 'ally')) expect(u.hp, u.kind).toBe(GAME.units[u.kind].hp);
  });

  it('a ram does to the castle twice its blow, as to any building', () => {
    const s = night();
    put(king(s), 14.5, 8.5);
    const ram = foe(s, 'ram', LENGTH - 4);
    const before = s.buildings[CASTLE_SPOT].hp;
    const events = run(s, 12);
    const blows = events.filter((e) => e.type === 'unitAttacked' && e.unitId === ram.id).length;
    expect(blows).toBeGreaterThan(1);
    expect(before - s.buildings[CASTLE_SPOT].hp).toBe(blows * GAME.units.ram.attack.damage * 2);
  });

  it('four spearmen and the king who stand in the road are no plug: a marauder comes to the castle in the time the road takes', () => {
    const free = night();
    put(king(free), 14.5, 8.5);
    const alone = arrival(free, foe(free, 'marauder'));

    const s = night(['BI:spearmen']);
    order(s, { type: 'squadHold', squads: ['BI'], x: 8.5, y: 1.5 });
    put(king(s), 9.5, 1.5);
    run(s, 8);
    expect(s.units.filter((u) => u.soldier !== null && Math.abs(u.y - 1.5) < 0.8 && Math.abs(u.x - 8.5) < 1.2)).toHaveLength(4);
    const u = foe(s, 'marauder');
    const held = arrival(s, u);
    // They struck it all the way past, and it did not slow down.
    expect(held.events.filter((e) => e.type === 'unitHit' && e.unitId === u.id).length).toBeGreaterThan(4);
    expect(held.sec).toBeGreaterThan(alone.sec * 0.9);
    expect(held.sec).toBeLessThan(alone.sec * 1.1);
    expect(held.events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
    // Without the rule the same five hold it for good: one who strikes gives no ground to one who walks.
    const plain = night(['BI:spearmen'], PLAIN);
    order(plain, { type: 'squadHold', squads: ['BI'], x: 8.5, y: 1.5 }, PLAIN);
    put(king(plain), 9.5, 1.5);
    run(plain, 8, PLAIN);
    const stopped = foe(plain, 'marauder', 0, PLAIN);
    run(plain, alone.sec * 1.1, PLAIN);
    expect(stopped.enemy!.progress).toBeLessThan(LENGTH - 3);
  });

  it('the king\'s rush throws an enemy across the strip of grass, and it comes back to its own stretch of the road', () => {
    const s = night();
    const u = foe(s, 'marauder', 8);                       // on the upper stretch, going east
    put(king(s), 8.5, 0.4);
    order(s, { type: 'move', x: 0, y: 1 });
    order(s, { type: 'ability' });
    order(s, { type: 'move', x: 0, y: 0 });
    const events: GameEvent[] = [];
    let lowest = u.y, last = u.enemy!.progress, east = 0;
    for (let i = 0; i < 60 * 30 && !events.some((e) => e.type === 'unitAttacked'); i += 1) {
      // The king goes out of the way once the blow is dealt.
      if (i === 30) put(king(s), 14.5, 8.5);
      step(s, WORLD);
      events.push(...drainEvents(s));
      lowest = Math.max(lowest, u.y);
      east = Math.max(east, u.x);
      // Its place along the road never jumps to another stretch: it is counted, and set right only to
      // where it stands on its own road, a step or two on.
      expect(u.enemy!.progress - last).toBeLessThanOrEqual(2);
      expect(u.enemy!.progress).toBeGreaterThanOrEqual(last);
      last = u.enemy!.progress;
    }
    expect(events.some((e) => e.type === 'unitHit' && e.unitId === u.id && e.source?.via === 'ability')).toBe(true);
    expect(lowest).toBeGreaterThan(2.5);                   // thrown off the road, into the strip
    expect(east).toBeGreaterThan(13);                      // and went the whole way round by the east end
    expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
    expect(attacked(events)).toEqual([CASTLE_SPOT]);
  });

  it('an enemy carried on along its road by the crowd comes back to the road where it stands, not where it was counted', () => {
    const s = night();
    put(king(s), 14.5, 8.5);
    const u = foe(s, 'ram', 8);
    // Three cells further on than its count says, a little off the road, and told to come back.
    put(u, 11.5, 3.4);
    u.enemy!.mode = 'return';
    for (let i = 0; i < 10 * 30 && u.enemy!.mode === 'return'; i += 1) step(s, WORLD);
    expect(u.enemy!.mode).toBe('lane');
    expect(u.enemy!.progress).toBeGreaterThanOrEqual(11);
    expect(u.x).toBeGreaterThanOrEqual(11.5);              // it did not walk back
    expect(drainEvents(s).filter((e) => e.type === 'unitUnstuck')).toEqual([]);
  });

  it('an enemy sent back to its road goes to its own stretch of it, not to the nearest one', () => {
    const s = night();
    put(king(s), 14.5, 8.5);
    const u = foe(s, 'marauder', 8);
    // Nearer to the lower stretch than to its own, and told to come back.
    put(u, 8.5, 4.4);
    u.enemy!.mode = 'return';
    for (let i = 0; i < 10 * 30 && u.enemy!.mode === 'return'; i += 1) step(s, WORLD);
    expect(u.enemy!.mode).toBe('lane');
    expect(u.enemy!.progress).toBeGreaterThanOrEqual(8);
    expect(u.enemy!.progress).toBeLessThan(8.2);
    expect(u.y).toBeLessThan(2.3);
  });

  it('a whole night costs no building: the night ends with none lost and none destroyed', () => {
    const world = createWorld({ ...CONTENT, lands: { road: ROAD } }, 'road');
    const s = createGame(world, { seed: 11 });
    s.gold = 999;
    for (const [spotId, variantId] of [['T', 'arrowtower'], ['R', 'goldmine'], ['BI', 'spearmen'], ['M', 'windmill']]) {
      expect(applyCommand(s, world, { type: 'build', spotId, variantId })).toEqual({ ok: true });
    }
    expect(applyCommand(s, world, { type: 'startNight' })).toEqual({ ok: true });
    const events: GameEvent[] = [];
    for (let i = 0; i < 300 * 30 && s.phase === 'night'; i += 1) {
      step(s, world);
      events.push(...drainEvents(s));
    }
    const ended = events.find((e) => e.type === 'nightEnded');
    expect(ended).toMatchObject({ buildingsLost: 0, buildingPenalty: 0, kingFalls: 0 });
    expect(events.filter((e) => e.type === 'buildingDestroyed')).toEqual([]);
    expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
    expect(struck(events, s)).toBe(0);
    expect(attacked(events).filter((id) => id !== CASTLE_SPOT)).toEqual([]);
  });
});

describe('a land that opens a variant', () => {
  it('offers it whatever the loadout, and another land does not', () => {
    const locked: Content = {
      ...CONTENT,
      buildings: { ...CONTENT.buildings, tower: { ...CONTENT.buildings.tower, variants: CONTENT.buildings.tower.variants.map((v) => (v.id === 'catapult' ? { ...v, locked: true } : v)) } },
    };
    const closed = createWorld({ ...locked, lands: { road: ROAD } }, 'road');
    const opened = createWorld({ ...locked, lands: { road: { ...ROAD, opens: ['catapult'] } } }, 'road');
    const ids = (world: World): string[] => allowedVariants(createGame(world, { seed: 1 }), world, 'tower').map((v) => v.id);
    expect(ids(closed)).toEqual(['arrowtower']);
    expect(ids(opened)).toEqual(['arrowtower', 'catapult']);
    const s = createGame(opened, { seed: 1 });
    s.gold = 999;
    expect(applyCommand(s, opened, { type: 'build', spotId: 'T', variantId: 'catapult' })).toEqual({ ok: true });
    const t = createGame(closed, { seed: 1 });
    t.gold = 999;
    expect(applyCommand(t, closed, { type: 'build', spotId: 'T', variantId: 'catapult' })).toEqual({ ok: false, reason: 'unknown-variant' });
  });
});
