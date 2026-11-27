import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { createGame, createWorld, damageUnit, drainEvents, removeDead, spawnEnemy, spotsNearLane, unitById, type ModDef } from '../../src/sim';
import { WORLD, battle, nightWith, order, withMods } from './helpers';

const HIT = { via: 'effect' as const };

describe('an enemy coming through a gate', () => {
  it('appears in the gate cell, to one side of the middle of its lane, with the numbers of its kind', () => {
    const s = battle();
    order(s, { type: 'startNight' });
    const u = spawnEnemy(s, WORLD, 'marauder', 'west');
    expect(u).toMatchObject({ id: 1, kind: 'marauder', side: 'enemy', hp: 30, maxHp: 30, speed: 1.6, damage: 5, effects: [] });
    expect(u.enemy).toMatchObject({ lane: 'west', mode: 'lane', progress: 0, targetSpot: null, givenUp: [] });
    expect(u.x).toBe(0.5);
    expect(Math.abs(u.y - 7.5)).toBeLessThanOrEqual(0.9);
    expect(u.y).toBe(7.5 - u.enemy!.offset);                     // going east, left is up the screen
    expect(drainEvents(s).at(-1)).toEqual({ type: 'unitSpawned', unitId: 1, kind: 'marauder', gateId: 'west' });
  });

  it('gets the next id, and the place across the lane it is given: the middle when none is', () => {
    const s = battle();
    order(s, { type: 'startNight' });
    const units = [-0.6, 0, 0.6, undefined].map((offset) => spawnEnemy(s, WORLD, 'hound', 'east', offset));
    expect(units.map((u) => u.id)).toEqual([1, 2, 3, 4]);
    expect(units.map((u) => u.enemy!.offset)).toEqual([-0.6, 0, 0.6, 0]);
    // The east lane runs west along row 7: its left is the south.
    expect(units.map((u) => [u.x, u.y])).toEqual([[25.5, 7.5 - 0.6], [25.5, 7.5], [25.5, 7.5 + 0.6], [25.5, 7.5]]);
  });

  it('is plain data: it survives JSON as it is', () => {
    const s = battle();
    order(s, { type: 'startNight' });
    const u = spawnEnemy(s, WORLD, 'armored', 'north');
    expect(JSON.parse(JSON.stringify(u))).toEqual(u);
  });

  it('refuses an unknown kind or gate', () => {
    const s = battle();
    order(s, { type: 'startNight' });
    expect(() => spawnEnemy(s, WORLD, 'dragon', 'west')).toThrow(/cannot spawn dragon at west/);
    expect(() => spawnEnemy(s, WORLD, 'hound', 'south')).toThrow(/cannot spawn hound at south/);
  });

  it('carries what modifiers make of its kind: tougher and faster enemies', () => {
    const mods: Record<string, ModDef> = {
      hardened: { id: 'hardened', stats: [{ stat: 'unit.maxHp', op: 'mul', value: 1.4, only: { side: 'enemy' } }] },
      swift: { id: 'swift', stats: [{ stat: 'unit.speed', op: 'mul', value: 1.25, only: { units: ['hound'] } }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['hardened', 'swift'] } });
    order(s, { type: 'startNight' }, world);
    expect(spawnEnemy(s, world, 'marauder', 'west')).toMatchObject({ hp: 42, maxHp: 42, speed: 1.6 });
    expect(spawnEnemy(s, world, 'hound', 'west')).toMatchObject({ hp: 25, speed: 2.9 * 1.25 });
  });

  it('is left alone by rules meant for buildings, and buildings by rules meant for units', () => {
    const mods: Record<string, ModDef> = {
      crossed: {
        id: 'crossed',
        stats: [
          { stat: 'unit.maxHp', op: 'mul', value: 3, only: { kinds: ['tower'] } },
          { stat: 'building.maxHp', op: 'mul', value: 3, only: { side: 'enemy' } },
          { stat: 'building.maxHp', op: 'mul', value: 3, only: { units: ['marauder'] } },
        ],
      },
      byLevel: { id: 'byLevel', stats: [{ stat: 'unit.damage', op: 'add', value: [1, 2, 3] }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: ['crossed'], mutations: [] } });
    expect(s.buildings.castle.hp).toBe(800);
    order(s, { type: 'startNight' }, world);
    expect(spawnEnemy(s, world, 'marauder', 'west').maxHp).toBe(30);
    // A unit has no level: a value by level without an owning building is a fault of the modifier.
    const t = createGame(world, { seed: 1, loadout: { perks: ['byLevel'], mutations: [] } });
    order(t, { type: 'startNight' }, world);
    expect(() => spawnEnemy(t, world, 'marauder', 'west')).toThrow(/byLevel: a value by level needs an owner/);
  });
});

describe('the lanes of the world', () => {
  it('know the spots within reach, the same ones the land test pins, and where along the lane each lies', () => {
    for (const lane of CONTENT.lands.greenford.lanes) {
      const info = WORLD.lanes.get(lane.gateId)!;
      expect(info.near.map((n) => n.spotId)).toEqual(spotsNearLane(WORLD, lane, CONTENT.combat.buildingReach));
    }
    const west = WORLD.lanes.get('west')!;
    expect(west.track.length).toBe(11);
    expect(west.wallAt).toBe(7);
    expect(Object.fromEntries(west.near.map((n) => [n.spotId, n.at]))).toEqual({ T2: 10, R1: 2, T3: 3, BA2: 5, BI1: 5 });
  });
});

describe('damage to a unit', () => {
  function one(kind: string) {
    const s = battle();
    nightWith(s, []);
    return { s, u: spawnEnemy(s, WORLD, kind, 'west') };
  }

  it('passes through armour by the table of the design, and reports what got through', () => {
    const light = one('marauder');
    damageUnit(light.s, WORLD, 1, 10, 'normal', HIT);
    expect(light.u.hp).toBe(20);
    damageUnit(light.s, WORLD, 1, 10, 'siege', HIT);
    expect(light.u.hp).toBe(14);

    const heavy = one('armored');
    damageUnit(heavy.s, WORLD, 1, 10, 'normal', HIT);
    expect(heavy.u.hp).toBe(104);
    damageUnit(heavy.s, WORLD, 1, 10, 'piercing', HIT);
    expect(heavy.u.hp).toBe(91);
    expect(drainEvents(heavy.s).filter((e) => e.type === 'unitHit')).toEqual([
      { type: 'unitHit', unitId: 1, amount: 6, source: HIT },
      { type: 'unitHit', unitId: 1, amount: 13, source: HIT },
    ]);
  });

  it('reports the fall once, with the place and the cause; the fallen stay until they are removed', () => {
    const { s, u } = one('hound');
    drainEvents(s);
    damageUnit(s, WORLD, 1, 9999, 'normal', { spotId: 'T1', via: 'attack' });
    damageUnit(s, WORLD, 1, 5, 'normal', HIT);
    expect(drainEvents(s)).toEqual([
      { type: 'unitHit', unitId: 1, amount: 18, source: { spotId: 'T1', via: 'attack' } },
      { type: 'unitDied', unitId: 1, kind: 'hound', x: u.x, y: u.y, source: { spotId: 'T1', via: 'attack' } },
    ]);
    expect(unitById(s, 1)?.hp).toBe(0);
    spawnEnemy(s, WORLD, 'hound', 'west');
    removeDead(s);
    expect(s.units.map((x) => x.id)).toEqual([2]);
  });

  it('ignores an unknown unit and amounts that are zero, negative or not a number', () => {
    const { s, u } = one('marauder');
    for (const amount of [0, -3, NaN]) damageUnit(s, WORLD, 1, amount, 'normal', HIT);
    damageUnit(s, WORLD, 77, 10, 'normal', HIT);
    expect(u.hp).toBe(30);
  });
});
