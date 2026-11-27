/** The three perks of the towers' group on a land of the march: each in a form of its own there, and as it was everywhere else. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { FORTIFICATIONS_MARCH } from '../../src/content/perks/fortifications';
import { MASONS, MASONS_MARCH } from '../../src/content/perks/masons';
import { STAKES_MARCH } from '../../src/content/perks/stakes';
import { STR_EN } from '../../src/content/strings.en';
import { STR } from '../../src/content/strings.ru';
import {
  activeMods, applyCommand, buildingAura, createGame, createWorld, drainEvents, footprintOf, maxHp, price, soldiersOf, spawnEnemy, step,
  type GameState, type World,
} from '../../src/sim';

const MARCH = createWorld(CONTENT, 'serpentine'), FORD = createWorld(CONTENT, 'greenford');
const game = (world: World, perks: string[]): GameState => {
  const s = createGame(world, { seed: 3, loadout: { perks, mutations: [] } });
  s.gold = 999;
  return s;
};
const spotOf = (world: World, kind: string): string => world.land.spots.find((x) => x.kind === kind)!.id;
const build = (s: GameState, world: World, variantId: string, level = 1, kind = 'tower'): string => {
  const spotId = spotOf(world, kind);
  expect(applyCommand(s, world, { type: 'build', spotId, variantId })).toEqual({ ok: true });
  for (let l = 2; l <= level; l += 1) {
    if (s.buildings.castle.level < l) expect(applyCommand(s, world, { type: 'upgrade', spotId: 'castle', ...(s.buildings.castle.level === 1 ? { variantId: 'citadel' } : {}) })).toEqual({ ok: true });
    expect(applyCommand(s, world, { type: 'upgrade', spotId })).toEqual({ ok: true });
  }
  return spotId;
};
/** The health of the first soldier of a squad built with these perks. */
const soldierHp = (world: World, perks: string[], variantId: string, kind: string): number => {
  const s = game(world, perks);
  const spotId = build(s, world, variantId, 1, kind);
  return soldiersOf(s, spotId)[0].maxHp;
};

describe('the towers\' perks on a land of the march', () => {
  it('are in force in their form for it there, and in their own everywhere else', () => {
    for (const id of ['fortifications', 'masons', 'stakes']) {
      const def = CONTENT.mods[id];
      expect(def.march!.id, id).toBe(id);
      expect(activeMods(game(MARCH, [id]), MARCH).map((m) => m.def)).toEqual([def.march]);
      expect(activeMods(game(FORD, [id]), FORD).map((m) => m.def)).toEqual([def]);
      expect(MARCH.land.idle, id).not.toContain(id);
      expect(STR[`perk.${id}.march`], id).toBeTruthy();
      expect(STR_EN[`perk.${id}.march`], id).toBeTruthy();
    }
    // The order has no form and no say there, as before.
    expect(CONTENT.mods.order.march).toBeUndefined();
    expect(activeMods(game(MARCH, ['order']), MARCH)).toEqual([]);
  });

  it('«Укрепления»: the blades that hold the road have more health; the tar is the land\'s own and burns as it did', () => {
    for (const variantId of ['spearmen', 'shieldbearers']) {
      const plain = soldierHp(MARCH, [], variantId, 'infantry');
      expect(soldierHp(MARCH, ['fortifications'], variantId, 'infantry'), variantId).toBe(Math.round(plain * FORTIFICATIONS_MARCH.hpMul));
      expect(soldierHp(MARCH, ['fortifications'], variantId, 'infantry'), variantId).toBeGreaterThan(plain);
      // On another land the perk only opens the tower.
      expect(soldierHp(FORD, ['fortifications'], variantId, 'infantry'), variantId).toBe(soldierHp(FORD, [], variantId, 'infantry'));
    }
    // Those who shoot are not dug in.
    expect(soldierHp(MARCH, ['fortifications'], 'bowmen', 'archers')).toBe(soldierHp(MARCH, [], 'bowmen', 'archers'));
    const plain = game(MARCH, []), with_ = game(MARCH, ['fortifications']);
    const a = build(plain, MARCH, 'tartower'), b = build(with_, MARCH, 'tartower');
    expect(buildingAura(with_, MARCH, with_.buildings[b])).toEqual(buildingAura(plain, MARCH, plain.buildings[a]));
  });

  it('«Каменщики»: stone is cheaper — towers and the castle — and no tower is sturdier for it', () => {
    const plain = game(MARCH, []), with_ = game(MARCH, ['masons']);
    expect(MASONS_MARCH.discountPct).toBe(10);
    expect([1, 2, 3].map((l) => price(plain, MARCH, 'tower', l as 1 | 2 | 3, 'arrowtower'))).toEqual([4, 7, 11]);
    expect([1, 2, 3].map((l) => price(with_, MARCH, 'tower', l as 1 | 2 | 3, 'arrowtower'))).toEqual([4, 7, 10]);
    // The castle's second level is 8 since 2026-10-08, and a tenth off 8 is still 8: the third shows it.
    expect(price(with_, MARCH, 'castle', 3, 'citadel')).toBeLessThan(price(plain, MARCH, 'castle', 3, 'citadel'));
    const a = build(plain, MARCH, 'arrowtower'), b = build(with_, MARCH, 'arrowtower');
    expect(maxHp(with_, MARCH, with_.buildings[b])).toBe(maxHp(plain, MARCH, plain.buildings[a]));
    // On another land the masons are what they were: sturdier, at the full price.
    const ford = game(FORD, ['masons']), bare = game(FORD, []);
    expect(price(ford, FORD, 'tower', 2, 'arrowtower')).toBe(7);
    const c = build(ford, FORD, 'arrowtower'), d = build(bare, FORD, 'arrowtower');
    expect(maxHp(ford, FORD, ford.buildings[c])).toBeCloseTo(maxHp(bare, FORD, bare.buildings[d]) * MASONS.hpMul);
  });

  it('«Колья»: an enemy within reach of a tower\'s stakes is hurt once a second, by the tower\'s level; one further off is not', () => {
    const hurt = (perks: string[], level: number, gap: number): number => {
      const s = game(MARCH, perks);
      const spotId = build(s, MARCH, 'catapult', level);
      expect(applyCommand(s, MARCH, { type: 'startNight' })).toEqual({ ok: true });
      s.spawns = [{ atTick: 1_000_000, gateId: MARCH.land.gates[0].id, enemy: 'marauder' }];
      const e = spawnEnemy(s, MARCH, 'marauder', MARCH.land.gates[0].id);
      const walls = footprintOf(MARCH, spotId)!;
      Object.assign(e, { x: walls.x + walls.w + gap, y: walls.y + walls.h / 2, hp: 100000, maxHp: 100000, speed: 0 });
      let taken = 0;
      for (let i = 0; i < 90; i += 1) {
        step(s, MARCH);
        for (const ev of drainEvents(s)) if (ev.type === 'unitHit' && ev.unitId === e.id && ev.source.modId === 'stakes') taken += ev.amount;
      }
      return taken;
    };
    // Three seconds, piercing on light armour: the damage as written.
    expect(hurt(['stakes'], 1, 0.5)).toBe(3 * STAKES_MARCH.damage[0]);
    expect(hurt(['stakes'], 2, 0.5)).toBe(3 * STAKES_MARCH.damage[1]);
    expect(hurt(['stakes'], 1, STAKES_MARCH.radius + 0.5)).toBe(0);
    expect(hurt([], 1, 0.5)).toBe(0);
  });
});
