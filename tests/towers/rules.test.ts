import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { CASTLE_SPOT, buildingAttack, createGame, createWorld, fromSave, toSave, type ModDef } from '../../src/sim';
import { WORLD, battle, build, order, withMods } from './helpers';

describe('the shot of a building', () => {
  it('is its variant\'s own, and does ×1.5 and ×2.2 the damage at levels 2 and 3', () => {
    const s = battle();
    build(s, ['T1:arrowtower', 'T2:catapult']);
    expect(buildingAttack(s, WORLD, s.buildings.T1)).toEqual({ damage: 12, damageType: 'normal', intervalSec: 0.7, range: 5.5, speed: 12 });
    expect(buildingAttack(s, WORLD, s.buildings.T2)).toEqual({
      damage: 30, damageType: 'normal', intervalSec: 3, range: 6.5, minRange: 2, splash: 1.2, speed: 6,
    });
    build(s, [], 3);
    order(s, { type: 'upgrade', spotId: 'T1' });
    order(s, { type: 'upgrade', spotId: 'T2' });
    expect(buildingAttack(s, WORLD, s.buildings.T1)!.damage).toBeCloseTo(18);
    expect(buildingAttack(s, WORLD, s.buildings.T2)!.damage).toBeCloseTo(45);
    order(s, { type: 'upgrade', spotId: 'T1' });
    expect(buildingAttack(s, WORLD, s.buildings.T1)).toMatchObject({ intervalSec: 0.7, range: 5.5 });
    expect(buildingAttack(s, WORLD, s.buildings.T1)!.damage).toBeCloseTo(26.4);
  });

  it('is nothing for a building that does not shoot', () => {
    const s = battle();
    build(s, ['M1:windmill', 'W1:wall', 'R1:goldmine', 'BA1:bowmen', 'BI1:spearmen']);
    for (const b of Object.values(s.buildings)) expect(buildingAttack(s, WORLD, b), b.spotId).toBeNull();
    build(s, [], 3);                                      // a castle of the Royal Court
    expect(buildingAttack(s, WORLD, s.buildings[CASTLE_SPOT])).toBeNull();
  });

  it('is the Citadel\'s as written, whatever the level: 12 at level 2, 18 at two targets at level 3', () => {
    const s = battle();
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    expect(buildingAttack(s, WORLD, s.buildings[CASTLE_SPOT])).toEqual({ damage: 12, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12 });
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    expect(buildingAttack(s, WORLD, s.buildings[CASTLE_SPOT])).toEqual({
      damage: 18, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12, targets: 2,
    });
  });

  it('is stronger with what strengthens the buildings it is meant for', () => {
    const mods: Record<string, ModDef> = {
      arsenal: { id: 'arsenal', stats: [{ stat: 'building.damage', op: 'mul', value: 1.2, only: { kinds: ['tower'] } }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: ['arsenal'], mutations: [] } });
    s.gold = 999;
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' }, world);
    build(s, ['T1:arrowtower'], 2, world);
    expect(buildingAttack(s, world, s.buildings.T1)!.damage).toBeCloseTo(12 * 1.5 * 1.2);
    expect(buildingAttack(s, world, s.buildings[CASTLE_SPOT])!.damage).toBe(12);
  });

  it('is the one a modifier puts in its place, taken as written', () => {
    const ballista = { damage: 40, damageType: 'piercing' as const, intervalSec: 2, range: 8, speed: 20 };
    const mods: Record<string, ModDef> = {
      ballistae: { id: 'ballistae', records: [{ slot: 'building.attack', value: ballista, only: { kinds: ['tower'] } }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: ['ballistae'], mutations: [] } });
    s.gold = 999;
    build(s, ['T1:catapult', 'M1:windmill'], 2, world);
    expect(buildingAttack(s, world, s.buildings.T1)).toEqual(ballista);
    expect(buildingAttack(s, world, s.buildings.M1)).toBeNull();
  });
});

describe('the data of the shots', () => {
  it('gives every tower a shot that can be made', () => {
    for (const v of CONTENT.buildings.tower.variants.filter((x) => !x.locked)) {
      const a = v.attack!;
      expect(a, v.id).toBeDefined();
      expect(a.damage > 0 && a.intervalSec > 0 && a.speed > 0 && a.range > (a.minRange ?? 0), v.id).toBe(true);
      // A shot must not fall behind the fastest enemy.
      expect(a.speed, v.id).toBeGreaterThan(Math.max(...Object.values(CONTENT.units).map((u) => u.speed)));
    }
    expect(CONTENT.combat.shotDamageByLevel).toEqual([1, 1.5, 2.2]);
    expect(CONTENT.combat.maxProjectiles).toBe(60);
  });

  it('keeps the shots out of every other building', () => {
    for (const def of Object.values(CONTENT.buildings)) {
      if (def.kind !== 'tower') for (const v of def.variants) expect(v.attack, v.id).toBeUndefined();
    }
  });
});

describe('a battle', () => {
  it('begins, and is loaded, with nothing in the air', () => {
    const s = battle();
    expect(s).toMatchObject({ projectiles: [], nextProjectileId: 1, reload: {} });
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, WORLD))), CONTENT)!;
    expect(loaded).toMatchObject({ projectiles: [], nextProjectileId: 1, reload: {} });
  });
});
