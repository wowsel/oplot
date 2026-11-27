import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, allowedVariants, damageBuilding, endNight, flag, fromSave, record, toSave } from '../../src/sim';
import { HIT, TEST_CONTENT, accept, game, quietNight, refuse, world } from './fixtures';

const throughJson = (v: unknown) => JSON.parse(JSON.stringify(v)) as Record<string, any>;

describe('flags', () => {
  it('are off unless an active modifier lists them', () => {
    expect(flag(game(), world, 'allBuildingsRuin')).toBe(false);
    expect(flag(game([], ['ruinAll']), world, 'allBuildingsRuin')).toBe(true);
  });

  it('can make every destroyed building a ruin that is repaired for gold', () => {
    const s = game([], ['ruinAll'], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, 'M1', 9999, HIT);
    const before = s.gold;
    endNight(s, world);
    expect(s.buildings.M1).toMatchObject({ ruined: true, hp: 0 });
    expect(s.gold - before).toBe(3);
    accept(s, { type: 'repair', spotId: 'M1' });
    expect(s.gold).toBe(before + 3 - 3);                 // half of the 6 put in
    expect(s.buildings.M1).toMatchObject({ ruined: false, hp: 150 });
  });

  it('leave a variant its say in its own health, whether the building is rebuilt in the morning or repaired', () => {
    const s = game([], ['ruinAll'], 100);
    const plain = game([], [], 100);
    for (const g of [s, plain]) {
      accept(g, { type: 'build', spotId: 'M1', variantId: 'stonemill' });
      accept(g, { type: 'startNight' });
      damageBuilding(g, world, 'M1', 9999, HIT);
      endNight(g, world);
    }
    expect(plain.buildings.M1.hp).toBe(300);
    expect(s.buildings.M1).toMatchObject({ ruined: true, hp: 0 });
    accept(s, { type: 'repair', spotId: 'M1' });
    expect(s.buildings.M1.hp).toBe(300);
    for (const g of [s, plain]) {
      g.events = [];
      expect(fromSave(JSON.parse(JSON.stringify(toSave(g, world))), TEST_CONTENT)).toEqual(g);
    }
  });

  it('never make the castle a ruin: its fall is the end of the battle', () => {
    const s = game([], ['ruinAll']);
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, CASTLE_SPOT, 9999, HIT);
    endNight(s, world);
    expect(s.phase).toBe('lost');
    expect(s.buildings[CASTLE_SPOT].ruined).toBe(false);
  });

  it('decide what a save may contain: a ruined mill loads only under the mutation', () => {
    const s = game([], ['ruinAll'], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    s.buildings.M1.ruined = true;
    s.buildings.M1.hp = 0;
    const save = throughJson(toSave(s, world));
    expect(fromSave(save, TEST_CONTENT)).not.toBeNull();
    expect(fromSave({ ...save, loadout: { perks: [], mutations: [] } }, TEST_CONTENT)).toBeNull();
  });
});

describe('locked variants', () => {
  it('are on offer only while a modifier unlocks them', () => {
    expect(allowedVariants(game(), world, 'mill').map((v) => v.id)).toEqual(['windmill', 'granary', 'stonemill']);
    expect(allowedVariants(game(['bakers']), world, 'mill').map((v) => v.id)).toEqual(['windmill', 'granary', 'bakery', 'stonemill']);
  });

  it('cannot be built without the unlock, and can with it', () => {
    refuse(game(), { type: 'build', spotId: 'M1', variantId: 'bakery' }, 'unknown-variant');
    const s = game(['bakers']);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'bakery' });
    const before = s.gold;
    quietNight(s);
    expect(s.gold - before).toBe(3 + 3);
  });

  it('are refused in a save whose loadout does not unlock them', () => {
    const s = game(['bakers']);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'bakery' });
    const save = throughJson(toSave(s, world));
    expect(fromSave(save, TEST_CONTENT)).not.toBeNull();
    expect(fromSave({ ...save, loadout: { perks: [], mutations: [] } }, TEST_CONTENT)).toBeNull();
  });
});

describe('records', () => {
  it('keep the usual record when no modifier replaces it', () => {
    const s = game();
    expect(record(s, world, 'building.attack', null, s.buildings[CASTLE_SPOT])).toBeNull();
  });

  it('give the citadel an attack that grows with its level, and nothing to the court', () => {
    const s = game([], [], 100);
    const castle = s.buildings[CASTLE_SPOT];
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    expect(record(s, world, 'building.attack', null, castle)).toEqual({ damage: 12, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12 });
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    expect(record(s, world, 'building.attack', null, castle)).toMatchObject({ damage: 18, targets: 2 });

    const court = game([], [], 100);
    accept(court, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    expect(record(court, world, 'building.attack', null, court.buildings[CASTLE_SPOT])).toBeNull();
  });

  it('replace the record of the owner only', () => {
    const s = game([], [], 100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(record(s, world, 'building.attack', null, s.buildings.M1)).toBeNull();
  });
});
