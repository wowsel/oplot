/** Plan 16: groups that come by one gate at one moment fill common rows; a ruin has no say in the night. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  applyCommand, createGame, createWorld, damageBuilding, gateOfSpot, incomeOf, nightSchedule, spawnsOf, startNight,
  type Content, type ModDef, type NightSchedule,
} from '../../src/sim';
import { gateOf } from '../../src/balance';
import { CONTENT as GAME } from '../../src/content';

const WORLD = createWorld(CONTENT, 'greenford');
const places = (schedule: NightSchedule) => spawnsOf(WORLD, schedule).map((s) => `${s.atTick}:${s.gateId}:${s.offset?.toFixed(3)}`);

describe('groups of one gate and one moment', () => {
  it('stand in common rows: two groups are placed as one group of both would be', () => {
    const two: NightSchedule = [
      { atSec: 3, gateId: 'west', units: [{ enemy: 'marauder', count: 4 }] },
      { atSec: 3, gateId: 'west', units: [{ enemy: 'hound', count: 3 }], bound: true },
    ];
    const one: NightSchedule = [{ atSec: 3, gateId: 'west', units: [{ enemy: 'marauder', count: 4 }, { enemy: 'hound', count: 3 }] }];
    expect(places(two)).toEqual(places(one));
    // Nobody stands on another's place.
    expect(new Set(places(two)).size).toBe(7);
    expect(spawnsOf(WORLD, two).map((s) => s.enemy).sort()).toEqual(spawnsOf(WORLD, one).map((s) => s.enemy).sort());
  });

  it('are placed as before when the moment or the gate differs', () => {
    const a: NightSchedule = [{ atSec: 3, gateId: 'west', units: [{ enemy: 'marauder', count: 4 }] }];
    const later: NightSchedule = [{ atSec: 9, gateId: 'west', units: [{ enemy: 'hound', count: 3 }] }];
    const elsewhere: NightSchedule = [{ atSec: 3, gateId: 'east', units: [{ enemy: 'hound', count: 3 }] }];
    expect(places([...a, ...later])).toEqual([...places(a), ...places(later)]);
    expect([...places([...a, ...elsewhere])].sort()).toEqual([...places(a), ...places(elsewhere)].sort());
  });
});

describe('the say of a building\'s variant in the night', () => {
  const pack: ModDef = {
    id: 'variant.pack',
    transformSchedule: (_ctx, schedule) => [...schedule, { atSec: 1, gateId: 'west', units: [{ enemy: 'hound', count: 2 }], bound: true }],
  };
  const content: Content = {
    ...CONTENT,
    buildings: { ...CONTENT.buildings, mine: { ...CONTENT.buildings.mine, ruinsWhenDestroyed: true, variants: [...CONTENT.buildings.mine.variants, { id: 'pack', mod: pack }] } },
  };
  const world = createWorld(content, 'greenford');
  const hounds = (schedule: NightSchedule): number => schedule.filter((w) => w.bound).length;

  it('stays when the building is knocked down in the night, and goes when it lies in ruins', () => {
    const s = createGame(world, { seed: 1 });
    s.gold = 999;
    expect(applyCommand(s, world, { type: 'build', spotId: 'R1', variantId: 'pack' })).toEqual({ ok: true });
    expect(hounds(nightSchedule(s, world))).toBe(1);
    startNight(s, world);
    damageBuilding(s, world, 'R1', 1e9, { via: 'effect' });
    expect(hounds(nightSchedule(s, world))).toBe(1);
    s.buildings.R1.ruined = true;
    expect(hounds(nightSchedule(s, world))).toBe(0);
  });
});

describe('a growing income with a bonus by level', () => {
  it('pays the bonus on top of the cap; without the field it pays as before', () => {
    const variants = [
      { id: 'plain', income: { type: 'growth' as const, start: 2, capPerLevel: [5, 5, 5] as const } },
      { id: 'deep', income: { type: 'growth' as const, start: 2, capPerLevel: [5, 5, 5] as const, bonusPerLevel: [0, 5, 11] as const } },
    ];
    const world = createWorld({ ...CONTENT, buildings: { ...CONTENT.buildings, mine: { ...CONTENT.buildings.mine, variants } } }, 'greenford');
    const pays = (variantId: string, level: 1 | 2 | 3, growth: number): number => {
      const s = createGame(world, { seed: 1 });
      s.gold = 999;
      expect(applyCommand(s, world, { type: 'build', spotId: 'R1', variantId })).toEqual({ ok: true });
      Object.assign(s.buildings.R1, { level, growth });
      return incomeOf(s, world, s.buildings.R1);
    };
    expect([pays('plain', 1, 0), pays('plain', 3, 0), pays('plain', 3, 9)]).toEqual([2, 2, 5]);
    expect([pays('deep', 1, 0), pays('deep', 1, 9), pays('deep', 2, 9), pays('deep', 3, 0), pays('deep', 3, 9)]).toEqual([2, 5, 10, 13, 16]);
  });
});

describe('the gate of a spot', () => {
  it('is what the bots took it for, on every spot of both lands', () => {
    for (const land of ['greenford', 'stonepass']) {
      const w = createWorld(GAME, land);
      for (const spot of w.land.spots) expect(gateOfSpot(w, spot.id), `${land} ${spot.id}`).toBe(gateOf(w, spot));
      expect(w.land.gates.map((g) => g.id)).toContain(gateOfSpot(w, w.land.spots[0].id));
    }
    expect(() => gateOfSpot(WORLD, 'nowhere')).toThrow(/no spot/);
  });
});
