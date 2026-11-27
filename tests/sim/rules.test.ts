import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, incomeOf, maxHp, price, repairCost, stoneDiscountPct } from '../../src/sim';
import { WORLD, accept, newGame } from '../helpers';

describe('quarry discount', () => {
  it('cuts the price of walls, towers and the castle, rounding up, and of nothing else', () => {
    const s = newGame(100);
    expect(price(s, WORLD, 'tower', 1)).toBe(4);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    expect(stoneDiscountPct(s, WORLD)).toBe(25);
    expect(price(s, WORLD, 'tower', 1)).toBe(3);    // 4 × 0.75 = 3
    expect(price(s, WORLD, 'tower', 2)).toBe(4);    // 5 × 0.75 = 3.75
    expect(price(s, WORLD, 'wall', 1)).toBe(2);     // 2 × 0.75 = 1.5
    expect(price(s, WORLD, 'castle', 2)).toBe(8);   // 10 × 0.75 = 7.5
    expect(price(s, WORLD, 'mill', 1)).toBe(6);
    expect(price(s, WORLD, 'mine', 1)).toBe(9);
    expect(price(s, WORLD, 'archers', 1)).toBe(5);
  });

  it('is charged at the discounted price', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    const before = s.gold;
    accept(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    expect(s.gold).toBe(before - 3);
  });

  it('does not add up: two quarries give the larger discount', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    accept(s, { type: 'build', spotId: 'R2', variantId: 'quarry' });
    expect(stoneDiscountPct(s, WORLD)).toBe(25);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'upgrade', spotId: 'R2' });
    expect(stoneDiscountPct(s, WORLD)).toBe(35);
  });

  it('vanishes while the quarry is a ruin', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    expect(stoneDiscountPct(s, WORLD)).toBe(0);
    expect(price(s, WORLD, 'tower', 1)).toBe(4);
  });

  it('never brings a price below 1', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    s.buildings.R1.level = 3;
    expect(stoneDiscountPct(s, WORLD)).toBe(50);
    expect(price(s, WORLD, 'wall', 1)).toBe(1);
  });

  it('leaves a price of zero at zero', () => {
    const s = newGame(100);
    expect(price(s, WORLD, 'castle', 1)).toBe(0);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    expect(price(s, WORLD, 'castle', 1)).toBe(0);
  });
});

describe('repairCost', () => {
  it('is half of the undiscounted gold put in, rounded up: 5, 10 and 16 for a mine', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    const costs = ([1, 2, 3] as const).map((level) => {
      s.buildings.R1.level = level;
      return repairCost(s, WORLD, s.buildings.R1);
    });
    expect(costs).toEqual([5, 10, 16]);
  });
});

describe('castle variants', () => {
  /** Health and income of the castle at levels 1, 2 and 3 with the given variant. */
  function castleByLevel(variantId: string) {
    const s = newGame(100);
    const castle = s.buildings[CASTLE_SPOT];
    const read = () => ({ hp: maxHp(s, WORLD, castle), income: incomeOf(s, WORLD, castle) });
    const out = [read()];
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId });
    out.push(read());
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    out.push(read());
    return out;
  }

  it('give the citadel 30% more health: 1690 and 2470, and the usual income', () => {
    expect(castleByLevel('citadel')).toEqual([{ hp: 800, income: 3 }, { hp: 1690, income: 5 }, { hp: 2470, income: 8 }]);
  });

  it('give the court 2 more gold at level 2 and 3 more at level 3: 7 and 11, and the usual health', () => {
    expect(castleByLevel('court')).toEqual([{ hp: 800, income: 3 }, { hp: 1300, income: 7 }, { hp: 1900, income: 11 }]);
  });
});
