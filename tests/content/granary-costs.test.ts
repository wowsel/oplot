/**
 * The granary's upgrades cost less than the mill's (6 / 6 / 9 against 6 / 9 / 12) since the owner's first
 * recorded game: he built two granaries and never raised one — "by day 6, when there is gold for it, it
 * no longer pays". A raised granary adds next to nothing on its first morning; at the lower price one
 * raised on day 3 or 4 clearly pays, and one raised on day 6 still comes back before the battle ends.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, incomeOf, nextGrowth, price, repairCost, type BuildingState, type GameState, type Level } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const NIGHTS = CONTENT.economy.nights;

/** A granary built on day 1 and left at level 1 until the morning of `day`, then raised to `level` — or one that sat at `from` since day 1. */
function raised(day: number, level: Level, from: Level = 1): { cost: number; gains: number[]; state: GameState } {
  const state = createGame(WORLD, { seed: 1, loadout: { perks: [], mutations: [] } });
  const b: BuildingState = { spotId: 'M1', kind: 'mill', variantId: 'granary', level: from, hp: 1, ruined: false, destroyedTonight: false, growth: 0 };
  state.buildings.M1 = b;
  for (let morning = 1; morning < day; morning += 1) b.growth = nextGrowth(state, WORLD, b);
  const cost = price(state, WORLD, 'mill', level, 'granary');
  const up: BuildingState = { ...b, level };
  const gains: number[] = [];
  // Income is paid after every night but the last: on day d there are NIGHTS − d mornings ahead.
  for (let k = 0; k < NIGHTS - day; k += 1) {
    gains.push(incomeOf(state, WORLD, up) - incomeOf(state, WORLD, b));
    b.growth = nextGrowth(state, WORLD, b);
    up.growth = nextGrowth(state, WORLD, up);
  }
  return { cost, gains, state };
}
const sum = (list: number[]): number => list.reduce((a, x) => a + x, 0);
/** After how many mornings the gains have covered the cost; null when they never do. */
const paysIn = (cost: number, gains: number[]): number | null => {
  let got = 0;
  for (const [i, g] of gains.entries()) { got += g; if (got >= cost) return i + 1; }
  return null;
};

describe('the granary\'s own costs', () => {
  it('are 6 / 6 / 9; the windmill and the bakery keep the mill\'s 6 / 9 / 12', () => {
    const state = createGame(WORLD, { seed: 1, loadout: { perks: [], mutations: [] } });
    expect([1, 2, 3].map((l) => price(state, WORLD, 'mill', l as Level, 'granary'))).toEqual([6, 6, 9]);
    for (const v of ['windmill', 'bakery', undefined]) expect([1, 2, 3].map((l) => price(state, WORLD, 'mill', l as Level, v))).toEqual([6, 9, 12]);
  });

  it('are what the commands take, and what a repair is counted from', () => {
    const state = createGame(WORLD, { seed: 1, loadout: { perks: [], mutations: [] } });
    state.gold = 100;
    state.buildings.castle.level = 3;
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'M1', variantId: 'granary' })).toEqual({ ok: true });
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'M2', variantId: 'windmill' })).toEqual({ ok: true });
    expect(state.gold).toBe(88);
    expect(applyCommand(state, WORLD, { type: 'upgrade', spotId: 'M1' })).toEqual({ ok: true });
    expect(state.gold).toBe(82);
    expect(applyCommand(state, WORLD, { type: 'upgrade', spotId: 'M2' })).toEqual({ ok: true });
    expect(state.gold).toBe(73);
    expect(applyCommand(state, WORLD, { type: 'upgrade', spotId: 'M1' })).toEqual({ ok: true });
    expect(state.gold).toBe(64);
    // Half of what was put in: 21 in the granary, 15 in the windmill of the second level.
    expect(repairCost(state, WORLD, state.buildings.M1)).toBe(11);
    expect(repairCost(state, WORLD, state.buildings.M2)).toBe(8);
  });

  it('make the second level bought on day 3 or 4 clearly pay, and one bought on day 6 come back by the last night', () => {
    const day3 = raised(3, 2), day4 = raised(4, 2), day6 = raised(6, 2), day7 = raised(7, 2), day8 = raised(8, 2);
    expect(day3.cost).toBe(6);
    expect(day3.gains).toEqual([0, 1, 3, 5, 5, 5, 5]);
    expect(sum(day3.gains) - day3.cost).toBe(18);
    expect(day4.gains).toEqual([0, 2, 4, 5, 5, 5]);
    expect(sum(day4.gains) - day4.cost).toBe(15);
    expect(paysIn(day4.cost, day4.gains)).toBe(3);
    // Day 6: four mornings ahead, back in three, eight over. At the old 9 it was back in three with five over.
    expect(day6.gains).toEqual([1, 3, 5, 5]);
    expect(paysIn(day6.cost, day6.gains)).toBe(3);
    expect(sum(day6.gains) - day6.cost).toBe(8);
    expect(paysIn(day7.cost, day7.gains)).toBe(3);
    expect(paysIn(day8.cost, day8.gains)).toBeNull();
  });

  it('make the third level of a grown granary pay back in three mornings', () => {
    const day6 = raised(6, 3, 2), day8 = raised(8, 3, 2);
    expect(day6.cost).toBe(9);
    expect(day6.gains).toEqual([1, 4, 5, 5]);
    expect(paysIn(day6.cost, day6.gains)).toBe(3);
    expect(paysIn(day8.cost, day8.gains)).toBeNull();
  });
});
