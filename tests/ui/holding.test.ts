/**
 * Plan 32 on the app's side: a spot that takes two kinds of building is offered whole, each offer at
 * the price of its own kind; and the men of a house say how many enemies they hold. No land of the
 * game has either yet: the land and the prices are this file's own, the hold is written into the state.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, price, soldiersOf, type Content, type GameState, type LandDef } from '../../src/sim';
import { buildOffer } from '../../src/ui/cards/info';
import { payback } from '../../src/ui/cards/payback';
import { heldBy, pillOf } from '../../src/ui/hud/pills';

const BASE = CONTENT.lands.greenford;
const spots: LandDef['spots'] = BASE.spots.map((s) => (s.id === 'BI1' ? { ...s, also: ['archers'] as const } : s));
const BOTH: Content = {
  ...CONTENT,
  // The two kinds at two prices: the price of an offer tells the kind it was priced by.
  buildings: { ...CONTENT.buildings, archers: { ...CONTENT.buildings.archers, costs: CONTENT.buildings.infantry.costs.map((c) => c + 3) as unknown as typeof CONTENT.buildings.archers.costs } },
  lands: { ...CONTENT.lands, greenford: { ...BASE, spots } },
};
const world = createWorld(BOTH, 'greenford');
const fresh = (gold = 2000): GameState => { const s = createGame(world, { seed: 5 }); s.gold = gold; return s; };

describe('a spot that takes two kinds of building', () => {
  it('offers the variants of both kinds, its own first, each at the price of its kind', () => {
    const s = fresh();
    const offer = buildOffer(s, world, 'BI1')!;
    expect(offer.takes).toEqual(['infantry', 'archers']);
    const kinds = offer.variants.map((v) => offer.kinds[v.id]);
    expect(kinds.indexOf('archers')).toBeGreaterThan(0);
    expect(kinds.slice(0, kinds.indexOf('archers')).every((k) => k === 'infantry')).toBe(true);
    expect(kinds.slice(kinds.indexOf('archers')).every((k) => k === 'archers')).toBe(true);
    for (const v of offer.variants) expect(offer.costs[v.id]).toBe(price(s, world, offer.kinds[v.id], 1, v.id));
    const bow = offer.variants.find((v) => offer.kinds[v.id] === 'archers')!;
    const spear = offer.variants.find((v) => offer.kinds[v.id] === 'infantry')!;
    expect(offer.costs[bow.id]).not.toBe(offer.costs[spear.id]);
    expect(offer.cost).toBe(Math.min(...offer.variants.map((v) => offer.costs[v.id])));
  });

  it('says what stands in the way of each offer by its own price', () => {
    const s = fresh();
    const full = buildOffer(s, world, 'BI1')!;
    const bow = full.variants.find((v) => full.kinds[v.id] === 'archers')!;
    const spear = full.variants.find((v) => full.kinds[v.id] === 'infantry')!;
    s.gold = Math.min(full.costs[bow.id], full.costs[spear.id]);
    const poor = buildOffer(s, world, 'BI1')!;
    const dear = full.costs[bow.id] > full.costs[spear.id] ? bow : spear;
    const cheap = dear === bow ? spear : bow;
    expect(poor.blockedBy[cheap.id]).toBeNull();
    expect(poor.blockedBy[dear.id]).toEqual({ why: 'gold', missing: full.costs[dear.id] - s.gold });
  });

  it('a spot of one kind is offered as it always was', () => {
    const s = fresh();
    const offer = buildOffer(s, world, 'BI2')!;
    expect(offer.takes).toEqual(['infantry']);
    expect(offer.variants.every((v) => offer.kinds[v.id] === 'infantry')).toBe(true);
  });

  it('what is built there is of the kind of its variant, and the payback of an offer does not stumble on it', () => {
    const s = fresh();
    const offer = buildOffer(s, world, 'BI1')!;
    const bow = offer.variants.find((v) => offer.kinds[v.id] === 'archers')!;
    expect(() => payback(s, world, 'BI1', 1, bow.id)).not.toThrow();
    expect(applyCommand(s, world, { type: 'build', spotId: 'BI1', variantId: bow.id })).toEqual({ ok: true });
    expect(s.buildings.BI1.kind).toBe('archers');
    expect(buildOffer(s, world, 'BI1')).toBeNull();
    expect(pillOf(s, world, 'BI1')!.nameKey).toBe(`variant.${bow.id}.name`);
  });
});

describe('the men of a house say how many enemies they hold', () => {
  const staged = (): { s: GameState; men: number[] } => {
    const s = fresh();
    expect(applyCommand(s, world, { type: 'build', spotId: 'BI2', variantId: 'spearmen' })).toEqual({ ok: true });
    const men = soldiersOf(s, 'BI2').map((u) => u.id);
    expect(men.length).toBeGreaterThan(1);
    const kind = Object.keys(BOTH.units).find((id) => BOTH.units[id].side === 'enemy')!;
    const foe = (id: number, pinnedBy?: number[]) => ({ ...structuredClone(s.units.find((u) => u.id === men[0])!), id, kind, side: 'enemy' as const, soldier: null, enemy: { pinnedBy } });
    // Written straight into the state: the count reads nothing but who is held by whom.
    s.units.push(foe(9001, [men[0]]) as never, foe(9002, [men[1], men[0]]) as never, foe(9003) as never, foe(9004, [123456]) as never);
    return { s, men };
  };

  it('counts the enemies with a hand of one of its men on them, each once', () => {
    const { s } = staged();
    expect(heldBy(s, 'BI2')).toBe(2);
    expect(pillOf(s, world, 'BI2')!.holds).toBe(2);
  });

  it('says nothing when it holds nobody: no enemy held, or its men fallen', () => {
    const { s, men } = staged();
    for (const u of s.units) if (men.includes(u.id)) u.hp = 0;
    expect(heldBy(s, 'BI2')).toBe(0);
    const calm = fresh();
    applyCommand(calm, world, { type: 'build', spotId: 'BI2', variantId: 'spearmen' });
    expect(pillOf(calm, world, 'BI2')!.holds).toBeNull();
    expect(heldBy(calm, 'T1')).toBe(0);
  });
});
