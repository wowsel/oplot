/**
 * Plan 13: the economy is a dilemma. A static check of the game's own numbers: a farm pays for itself
 * slowly, every level costs more than the one before, and a farm lost at night is lost gold.
 * After the owner's third game the upgrades of the farms are a quarter cheaper (the mine's first
 * upgrade 15 → 10): a second level pays for itself in about two nights, a third in about three.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { createGame, createWorld, incomeOf, nextGrowth, type BuildingKind, type BuildingState } from '../../src/sim';

const { buildings, economy } = CONTENT;

/** Nights a level of a farm takes to pay for itself: its price by what it adds to the income. */
function payback(kind: 'mill' | 'mine', variantId: string): number[] {
  const income = buildings[kind].variants.find((v) => v.id === variantId)!.income!;
  if (income.type !== 'flat') throw new Error('flat incomes only');
  return buildings[kind].costs.map((cost, i) => cost / (income.perLevel[i] - (i === 0 ? 0 : income.perLevel[i - 1])));
}

describe('the economy', () => {
  it.each([['mill', 'windmill'], ['mine', 'goldmine']] as const)('pays back a %s level by level: the first and the second in about two nights, the third in about three', (kind, variantId) => {
    const [first, second, third] = payback(kind, variantId);
    expect(first).toBeGreaterThanOrEqual(1.8);
    expect(first).toBeLessThanOrEqual(2.3);
    expect(second).toBeGreaterThanOrEqual(1.8);
    expect(second).toBeLessThanOrEqual(2.3);
    expect(third).toBeGreaterThanOrEqual(2.7);
    expect(third).toBeLessThanOrEqual(3.3);
  });

  it('makes the third level of anything a commitment: at least two and a half times the first, and twice for a farm', () => {
    for (const kind of Object.keys(buildings) as BuildingKind[]) {
      if (kind === 'castle') continue;
      const [first, second, third] = buildings[kind].costs;
      expect(second, kind).toBeGreaterThan(first);
      expect(third / first, kind).toBeGreaterThanOrEqual(buildings[kind].economic ? 2 : 2.5);
    }
  });

  // Two fifths cheaper since 2026-10-08 (the owner: «срезать процентов на 40 апгрейд самого замка»): 8 and 22.
  // The third level is still the dearest thing there is; the second is no dearer than a farm's or a squad's.
  it('makes the castle\'s third level the dearest thing there is, and its second no dearer than a mine\'s', () => {
    const [first, second, third] = buildings.castle.costs;
    const others = (level: number) => Math.max(...(Object.keys(buildings) as BuildingKind[]).filter((k) => k !== 'castle').map((k) => buildings[k].costs[level]));
    expect([first, second, third]).toEqual([0, 8, 22]);
    expect(second).toBeLessThanOrEqual(others(1));
    expect(third).toBeGreaterThan(others(2));
  });

  it('lets a barn raised on the sixth day, two mornings old, earn its price back by the last morning', () => {
    // The owner's case: a barn built on day 4 has paid 1 and 2 and stands at +3; its second level costs 9.
    const world = createWorld(CONTENT, 'greenford');
    const state = createGame(world, { seed: 1 });
    const paid = (level: 1 | 2, mornings: number): number[] => {
      const b: BuildingState = { spotId: 'M1', kind: 'mill', variantId: 'granary', level, hp: 1, ruined: false, destroyedTonight: false, growth: 2 };
      return Array.from({ length: mornings }, () => { const gold = incomeOf(state, world, b); b.growth = nextGrowth(state, world, b); return gold; });
    };
    // Four mornings are left after nights 6, 7, 8 and 9.
    expect(paid(1, 4)).toEqual([3, 4, 4, 4]);
    expect(paid(2, 4)).toEqual([3, 5, 7, 9]);
    const gain = paid(2, 4).reduce((a, x) => a + x, 0) - paid(1, 4).reduce((a, x) => a + x, 0);
    expect(gain).toBe(buildings.mill.costs[1]);
  });

  it('leaves no ruin: a farm lost at night costs that morning\'s income and stands again', () => {
    for (const kind of Object.keys(buildings) as BuildingKind[]) expect(buildings[kind].ruinsWhenDestroyed, kind).toBe(false);
  });

  it('gives from the castle far less than a land\'s farms can: the farms are what a battle is paid with', () => {
    const best = (kind: 'mill' | 'mine') => Math.max(...buildings[kind].variants.map((v) => (v.income?.type === 'flat' ? v.income.perLevel[2] : 0)));
    const farms = CONTENT.lands.greenford.spots.reduce((sum, s) => sum + (s.kind === 'mill' || s.kind === 'mine' ? best(s.kind) : 0), 0);
    expect(farms).toBeGreaterThan(economy.castleIncome[2] * 3);
    expect(economy.startGold).toBeGreaterThanOrEqual(buildings.mill.costs[0] + buildings.wall.costs[0] + buildings.infantry.costs[0]);
  });
});
