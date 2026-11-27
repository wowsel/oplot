import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { applyCommand, createGame, createWorld, nightSchedule, scout, spawnsOf, type ModDef, type NightSchedule } from '../../src/sim';
import { TEST_CONTENT } from '../mods/fixtures';
import { WORLD, battle, order, withMods } from './helpers';

const land = CONTENT.lands.greenford;

/** The table of the design, section 6.4: night → gate → enemy → count. */
const TABLE: Record<string, Record<string, number>>[] = [
  { west: { marauder: 6 } },
  { west: { hound: 3 }, east: { marauder: 8 } },
  { west: { marauder: 6 }, east: { hound: 4 } },
  { west: { hound: 5 }, east: { marauder: 8, armored: 2 } },
  { west: { marauder: 8, hound: 6 }, north: { marauder: 4 } },
  { east: { armored: 6, marauder: 6 }, north: { hound: 6 } },
  { west: { ram: 1, marauder: 10 }, east: { hound: 6 } },
  { west: { marauder: 10 }, east: { hound: 8 }, north: { ram: 2, armored: 6 } },
  { west: { marauder: 12, armored: 4 }, east: { marauder: 12, ram: 1 }, north: { hound: 10, armored: 4 } },
  { west: { marauder: 14 }, east: { chief: 1, armored: 8, ram: 2 }, north: { hound: 10 } },
];

function totals(schedule: NightSchedule): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const w of schedule) {
    for (const u of w.units) {
      out[w.gateId] ??= {};
      out[w.gateId][u.enemy] = (out[w.gateId][u.enemy] ?? 0) + u.count;
    }
  }
  return out;
}

describe('the waves of the first land', () => {
  it('cover all ten nights and add up to the table of the design', () => {
    expect(land.nights).toHaveLength(CONTENT.economy.nights);
    land.nights.forEach((night, i) => expect(totals(night), `night ${i + 1}`).toEqual(TABLE[i]));
  });

  it('use a gate only from its first night on, and only enemies that exist', () => {
    land.nights.forEach((night, i) => {
      for (const w of night) {
        const gate = land.gates.find((g) => g.id === w.gateId)!;
        expect(gate.firstNight, `night ${i + 1}, ${w.gateId}`).toBeLessThanOrEqual(i + 1);
        for (const u of w.units) expect(CONTENT.units[u.enemy]?.side).toBe('enemy');
      }
    });
  });

  it('send the last group within half a minute, and at most 43 enemies in a night', () => {
    const sizes = land.nights.map((night) => night.reduce((sum, w) => sum + w.units.reduce((a, u) => a + u.count, 0), 0));
    expect(Math.max(...sizes)).toBe(43);
    for (const night of land.nights) expect(Math.max(...night.map((w) => w.atSec))).toBeLessThanOrEqual(30);
  });
});

describe('the queue of a night', () => {
  it('lists every enemy once, soonest first, a group as a pack: rows of three on one step, the rows 0.4 s apart', () => {
    const spawns = spawnsOf(WORLD, [
      { atSec: 2, gateId: 'east', units: [{ enemy: 'hound', count: 2 }] },
      { atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 4 }, { enemy: 'armored', count: 3 }] },
    ]);
    expect(spawns.map((x) => `${x.atTick} ${x.gateId} ${x.enemy}`)).toEqual([
      '0 west marauder', '0 west marauder', '0 west marauder',
      '12 west marauder', '12 west armored', '12 west armored',
      '24 west armored',
      '60 east hound', '60 east hound',
    ]);
  });

  it('gives each enemy of a row its own place across the lane, the same every time: left, middle, right, a little off', () => {
    const pack = () => spawnsOf(WORLD, [{ atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 7 }] }]);
    const offsets = pack().map((x) => x.offset!);
    expect(pack()).toEqual(pack());
    const { packSpread, packJitter, laneScatter } = CONTENT.combat;
    for (const row of [offsets.slice(0, 3), offsets.slice(3, 6)]) {
      row.forEach((o, col) => expect(Math.abs(o - (col - 1) * packSpread)).toBeLessThanOrEqual(packJitter + 1e-9));
      expect(row[0]).toBeLessThan(row[1]);
      expect(row[1]).toBeLessThan(row[2]);
    }
    // The last row is short: the one enemy of it walks the middle.
    expect(Math.abs(offsets[6])).toBeLessThanOrEqual(packJitter + 1e-9);
    expect(new Set(offsets).size).toBeGreaterThan(3);
    for (const o of offsets) expect(Math.abs(o)).toBeLessThanOrEqual(laneScatter);
  });

  it('sends a pack one by one through a gate too narrow for a row', () => {
    // The west gate of a land whose edge column is rock but for the gate's own cell.
    const narrow = { ...land, cells: land.cells.map((row, y) => (y === 6 || y === 8 ? `#${row.slice(1)}` : row)) };
    const world = createWorld({ ...CONTENT, lands: { greenford: narrow } }, 'greenford');
    const spawns = spawnsOf(world, [{ atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 3 }] }]);
    expect(spawns.map((x) => x.atTick)).toEqual([0, 12, 24]);
    expect(spawns.map((x) => x.offset)).toEqual([0, 0, 0]);
  });

  it('is filled when the night starts and belongs to the night of that day', () => {
    const s = battle(4);
    expect(s.spawns).toEqual([]);
    order(s, { type: 'startNight' });
    expect(s.spawns).toHaveLength(15);
    expect(s.tick).toBe(0);
  });

  it('refuses a schedule that names what the game does not have, before the night begins', () => {
    const group = (over: object) => [{ atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 2 }], ...over }];
    expect(() => spawnsOf(WORLD, group({ gateId: 'south' }))).toThrow('night schedule: unknown gate south');
    expect(() => spawnsOf(WORLD, group({ atSec: NaN }))).toThrow('night schedule: bad time NaN');
    expect(() => spawnsOf(WORLD, group({ units: [{ enemy: 'dragon', count: 1 }] }))).toThrow('night schedule: unknown enemy dragon');
    expect(() => spawnsOf(WORLD, group({ units: [{ enemy: 'hound', count: 2.5 }] }))).toThrow('night schedule: bad count 2.5 of hound');
    expect(() => spawnsOf(WORLD, group({ units: [{ enemy: 'hound', count: -1 }] }))).toThrow('night schedule: bad count -1 of hound');
    expect(spawnsOf(WORLD, group({ units: [{ enemy: 'hound', count: 0 }] }))).toEqual([]);
  });

  it('refuses a night that would never end: a group due after five minutes, or more enemies than the game is built for', () => {
    const group = (over: object) => [{ atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 2 }], ...over }];
    expect(() => spawnsOf(WORLD, group({ atSec: 301 }))).toThrow('night schedule: bad time 301');
    expect(() => spawnsOf(WORLD, group({ atSec: Infinity }))).toThrow('night schedule: bad time Infinity');
    expect(spawnsOf(WORLD, group({ units: [{ enemy: 'marauder', count: 150 }] }))).toHaveLength(150);
    expect(() => spawnsOf(WORLD, group({ units: [{ enemy: 'marauder', count: 151 }] }))).toThrow('night schedule: 151 enemies, at most 150');
  });

  it('leaves the battle as it was when a modifier spoils the schedule', () => {
    const mods: Record<string, ModDef> = {
      astray: { id: 'astray', transformSchedule: (_ctx, schedule) => schedule.map((w) => ({ ...w, gateId: 'south' })) },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['astray'] } });
    const before = structuredClone(s);
    expect(() => applyCommand(s, world, { type: 'startNight' })).toThrow('night schedule: unknown gate south');
    expect(s).toEqual(before);
  });

  it('is empty for a day past the last night instead of failing', () => {
    const s = battle(1);
    s.day = 99;
    expect(nightSchedule(s, WORLD)).toEqual([]);
  });
});

describe('scouting', () => {
  it('reports the coming night by gate and enemy', () => {
    expect(scout(battle(4), WORLD)).toEqual([
      { gateId: 'east', enemy: 'marauder', count: 8 },
      { gateId: 'west', enemy: 'hound', count: 5 },
      { gateId: 'east', enemy: 'armored', count: 2 },
    ]);
  });

  it('shows what the modifiers make of the night, and so does the queue', () => {
    const world = createWorld(TEST_CONTENT, 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['horde'] } });
    expect(scout(s, world)).toEqual([{ gateId: 'west', enemy: 'marauder', count: 10 }]);   // 3 × 1.4 = 4.2 → 5, twice
    order(s, { type: 'startNight' }, world);
    expect(s.spawns).toHaveLength(10);
  });
});
