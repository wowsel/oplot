import { describe, expect, it } from 'vitest';
import {
  CASTLE_SPOT, activeMods, fromSave, incomeOf, maxHp, price, repairCost, stat, statIn, stoneDiscountPct, toSave,
} from '../../src/sim';
import { TEST_CONTENT, accept, game, quietNight, world } from './fixtures';

describe('stat', () => {
  it('returns the base when no modifier touches it', () => {
    expect(stat(game(), world, 'startGold', 12)).toBe(12);
  });

  it('adds first and multiplies second, whatever the order of the modifiers: (12 + 6) × 0.5 = 9', () => {
    expect(game(['treasury'], ['poverty']).gold).toBe(9);
    expect(game(['poverty', 'treasury']).gold).toBe(9);
    expect(game(['treasury']).gold).toBe(18);
    expect(game([], ['poverty']).gold).toBe(6);
  });

  it('applies a ceiling after everything else: the castle of a pauper pays nothing even with a treasury', () => {
    const s = game(['treasury'], ['poverty']);
    expect(incomeOf(s, world, s.buildings[CASTLE_SPOT])).toBe(0);
    const before = s.gold;
    quietNight(s);
    expect(s.gold).toBe(before);
  });

  it('gives the castle of a treasurer one more gold, and nobody else', () => {
    const s = game(['treasury'], [], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(incomeOf(s, world, s.buildings[CASTLE_SPOT])).toBe(4);
    expect(incomeOf(s, world, s.buildings.M1)).toBe(2);
  });

  it('limits a rule to kinds of buildings: masons strengthen walls and towers only', () => {
    const s = game(['masons'], [], 100);
    accept(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    accept(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect([s.buildings.W1.hp, s.buildings.T1.hp, s.buildings.M1.hp, s.buildings[CASTLE_SPOT].hp]).toEqual([420, 350, 150, 800]);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'upgrade', spotId: 'W1' });
    expect(s.buildings.W1.hp).toBe(840);
  });

  it('never applies a rule limited to kinds when the number belongs to no building', () => {
    expect(stat(game(['masons']), world, 'building.maxHp', 100)).toBe(100);
  });

  it('gives the same answer from a list built once', () => {
    const s = game(['treasury'], ['poverty']);
    const mods = activeMods(s, world);
    expect(mods.map((m) => m.def.id)).toEqual(['treasury', 'poverty']);
    expect(statIn(mods, 'startGold', 12)).toBe(stat(s, world, 'startGold', 12));
  });

  it('knows a building by its spot, not by the object: a copy of the owner is still the owner', () => {
    const s = game([], [], 100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    expect(incomeOf(s, world, { ...s.buildings[CASTLE_SPOT] })).toBe(7);
  });

  it('refuses a value by level where there is no level to take it from', () => {
    const s = game([], [], 100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    const perk = { def: { id: 'odd', stats: [{ stat: 'startGold' as const, op: 'add' as const, value: [1, 2, 3] as const }] }, owner: null };
    expect(() => statIn([perk], 'startGold', 0)).toThrow(/odd: a value by level/);
  });

  it('multiplies multipliers of different modifiers: a citadel is ×1.3 on top of nothing else', () => {
    const s = game(['masons'], [], 100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    expect(maxHp(s, world, s.buildings[CASTLE_SPOT])).toBe(1690);
  });
});

describe('effects of building variants', () => {
  it('act only while the building stands and follow its level', () => {
    const s = game([], [], 100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    expect(stoneDiscountPct(s, world)).toBe(25);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'upgrade', spotId: 'R1' });
    expect(stoneDiscountPct(s, world)).toBe(35);
    expect(price(s, world, 'tower', 1)).toBe(3);     // 4 × 0.65 = 2.6
    s.buildings.R1.hp = 0;
    expect(stoneDiscountPct(s, world)).toBe(0);
  });

  it('take the larger of two floors instead of adding them up', () => {
    const s = game([], [], 100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    accept(s, { type: 'build', spotId: 'R2', variantId: 'quarry' });
    expect(stoneDiscountPct(s, world)).toBe(25);
  });

  it('shape the building\'s own health from the moment it is built, and again when it is loaded', () => {
    const s = game([], [], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'stonemill' });
    accept(s, { type: 'build', spotId: 'M2', variantId: 'windmill' });
    expect([s.buildings.M1.hp, s.buildings.M2.hp]).toEqual([300, 150]);
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, world))), TEST_CONTENT)!;
    expect([loaded.buildings.M1.hp, loaded.buildings.M2.hp]).toEqual([300, 150]);
  });

  it('marked for the owner touch the owner only: the court pays more, a mill beside it does not', () => {
    const s = game([], [], 100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(incomeOf(s, world, s.buildings[CASTLE_SPOT])).toBe(7);
    expect(incomeOf(s, world, s.buildings.M1)).toBe(2);
  });
});

describe('repair cost', () => {
  it('can be capped by a modifier: insurance repairs a mine for nothing', () => {
    const s = game(['insurance'], [], 9);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    expect(repairCost(s, world, s.buildings.R1)).toBe(0);
    accept(s, { type: 'repair', spotId: 'R1' });
    expect(s).toMatchObject({ gold: 0 });
    expect(s.buildings.R1).toMatchObject({ ruined: false, hp: 200 });
  });
});
