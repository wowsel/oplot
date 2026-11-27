import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, nextGrowth, price, step, type GameState, type Level } from '../../src/sim';
import { economyChoices, economyOver, payback, payoutsLeft } from '../../src/ui/cards/payback';

const world = createWorld(CONTENT, 'greenford');
const N = CONTENT.economy.nights;
const B = CONTENT.buildings;
const spotOf = (kind: string): string => world.land.spots.find((s) => s.kind === kind)!.id;
const fresh = (day = 1, gold = 1000): GameState => {
  const s = createGame(world, { seed: 7 });
  s.day = day;
  s.gold = gold;
  return s;
};
const flat = (kind: 'mill' | 'mine', id: string): readonly number[] => {
  const income = B[kind].variants.find((v) => v.id === id)!.income!;
  if (income.type !== 'flat') throw new Error('not flat');
  return income.perLevel;
};

describe('whether a purchase for income pays back', () => {
  it('counts a morning after every night but the last', () => {
    expect(payoutsLeft(fresh(1), world)).toBe(N - 1);
    expect(payoutsLeft(fresh(N - 2), world)).toBe(2);
    expect(payoutsLeft(fresh(N), world)).toBe(0);
  });

  it('agrees with the battle itself: a mill built on a day is paid for on every morning that follows, and on none after the last night', () => {
    // Nights nobody comes on: each ends by itself, and what the mornings pay is counted.
    const quiet = createWorld({ ...CONTENT, lands: { ...CONTENT.lands, greenford: { ...CONTENT.lands.greenford, nights: CONTENT.lands.greenford.nights.map(() => []) } } }, 'greenford');
    const from = N - 3;
    const s = createGame(quiet, { seed: 7 });
    s.day = from;
    s.gold = 1000;
    const mill = spotOf('mill');
    const said = payback(s, quiet, mill, 1, 'windmill')!;
    expect(applyCommand(s, quiet, { type: 'build', spotId: mill, variantId: 'windmill' }).ok).toBe(true);
    let paid = 0, mornings = 0;
    for (let guard = 0; guard < 200_000 && s.phase !== 'won' && s.phase !== 'lost'; guard += 1) {
      if (s.phase === 'day') expect(applyCommand(s, quiet, { type: 'startNight' }).ok).toBe(true);
      s.events.length = 0;
      step(s, quiet);
      for (const e of s.events) {
        if (e.type === 'income' && e.spotId === mill) {
          paid += e.amount;
          mornings += 1;
        }
      }
    }
    expect(s.phase).toBe('won');
    expect(mornings).toBe(said.payoutsLeft);
    expect(mornings).toBe(N - from);
    expect(paid - said.price).toBe(said.net);
  });

  it('says of a mill and a mine what the game\'s numbers say: price over income, rounded up', () => {
    for (const [kind, id] of [['mill', 'windmill'], ['mine', 'goldmine'], ['mine', 'quarry']] as const) {
      const s = fresh(1);
      const p = payback(s, world, spotOf(kind), 1, id)!;
      const cost = price(s, world, kind, 1);
      expect(p.price).toBe(cost);
      expect(p.added).toBe(flat(kind, id)[0]);
      expect(p.nights).toBe(Math.ceil(cost / flat(kind, id)[0]));
      expect(p.net).toBe(flat(kind, id)[0] * (N - 1) - cost);
      expect(p.pays).toBe(p.nights! <= N - 1);
    }
  });

  it('counts for an upgrade only what the level adds', () => {
    const s = fresh(2);
    const mill = spotOf('mill');
    expect(applyCommand(s, world, { type: 'build', spotId: mill, variantId: 'windmill' }).ok).toBe(true);
    s.buildings['castle'].level = 3;
    for (const level of [2, 3] as Level[]) {
      const p = payback(s, world, mill, level)!;
      const add = flat('mill', 'windmill')[level - 1] - flat('mill', 'windmill')[s.buildings[mill].level - 1];
      expect(p.added).toBe(add);
      expect(p.nights).toBe(Math.ceil(price(s, world, 'mill', level) / add));
      s.buildings[mill].level = level;
    }
    expect(payback(s, world, mill, 3)).toBeNull();
  });

  it('follows a granary morning by morning as it grows', () => {
    const s = fresh(1);
    const p = payback(s, world, spotOf('mill'), 1, 'granary')!;
    const income = B.mill.variants.find((v) => v.id === 'granary')!.income!;
    if (income.type !== 'growth') throw new Error('not growth');
    let sum = 0, nights = 0;
    while (sum < p.price) {
      sum += Math.min(income.start + nights, income.capPerLevel[0]);
      nights += 1;
    }
    expect(p.added).toBe(income.start);
    expect(p.nights).toBe(nights);
  });

  it('counts every way to build and every level at that variant\'s own price', () => {
    // A variant may cost its own; the line under an offer must weigh the price the button asks.
    for (const v of B.mill.variants.filter((x) => !x.locked)) {
      const s = fresh(1);
      const spot = spotOf('mill');
      expect(payback(s, world, spot, 1, v.id)!.price).toBe(price(s, world, 'mill', 1, v.id));
      expect(applyCommand(s, world, { type: 'build', spotId: spot, variantId: v.id }).ok).toBe(true);
      s.buildings['castle'].level = 3;
      for (const level of [2, 3] as Level[]) {
        const before = s.gold;
        const p = payback(s, world, spot, level)!;
        expect(p.price).toBe(price(s, world, 'mill', level, v.id));
        expect(p.price).toBe((v.costs ?? B.mill.costs)[level - 1]);
        expect(applyCommand(s, world, { type: 'upgrade', spotId: spot }).ok).toBe(true);
        // And the battle takes exactly that much.
        expect(before - s.gold).toBe(p.price);
      }
    }
  });

  it('a barn built on day 4 and raised on day 6 pays back: a raised barn climbs by its level every morning', () => {
    const s = fresh(4);
    const barn = spotOf('mill');
    expect(applyCommand(s, world, { type: 'build', spotId: barn, variantId: 'granary' }).ok).toBe(true);
    // Two mornings pass: days 5 and 6.
    for (let i = 0; i < 2; i += 1) s.buildings[barn].growth = nextGrowth(s, world, s.buildings[barn]);
    s.day = 6;
    s.buildings['castle'].level = 2;
    const p = payback(s, world, barn, 2)!;
    // Counted by hand from the game's numbers: what the barn pays each morning at level 1 and at level 2.
    const income = B.mill.variants.find((v) => v.id === 'granary')!.income!;
    if (income.type !== 'growth') throw new Error('not growth');
    const cap = income.capPerLevel;
    let g1 = s.buildings[barn].growth, g2 = g1, gained = 0, nights: number | null = null;
    const cost = price(s, world, 'mill', 2, 'granary');
    for (let k = 1; k <= N - 6; k += 1) {
      gained += Math.min(income.start + g2, cap[1]) - Math.min(income.start + g1, cap[0]);
      if (nights === null && gained >= cost) nights = k;
      g1 = Math.min(g1 + 1, cap[0] - income.start + 1);
      g2 = Math.min(g2 + 2, cap[1] - income.start + 1);
    }
    expect(p.payoutsLeft).toBe(N - 6);
    expect(p.net).toBe(gained - cost);
    expect(p.nights).toBe(nights);
    expect(p.net).toBeGreaterThanOrEqual(0);
    expect(p.pays).toBe(true);
  });

  it('on the last day nothing pays back, and says how much is lost', () => {
    const s = fresh(N);
    const p = payback(s, world, spotOf('mine'), 1, 'goldmine')!;
    expect(p.payoutsLeft).toBe(0);
    expect(p.pays).toBe(false);
    expect(p.net).toBe(-p.price);
  });

  it('tells the day from which no purchase for income pays back any more: late in the battle, never at its start, and for good', () => {
    let first = 0;
    for (let day = 1; day <= N; day += 1) {
      const over = economyOver(fresh(day), world);
      if (over && first === 0) first = day;
      if (first > 0) expect(over, `day ${day}`).toBe(true);
    }
    expect(first).toBeGreaterThan(N / 2);
    expect(first).toBeLessThanOrEqual(N);
    // The cheapest way to income on a bare land is what decides it.
    const quickest = Math.min(...economyChoices(fresh(1), world).map((c) => c.nights ?? Infinity));
    expect(first).toBe(N - quickest + 1);
    // At night there is nothing to say, and with nothing left to buy neither.
    const night = fresh(N);
    night.phase = 'night';
    expect(economyOver(night, world)).toBe(false);
  });
});
