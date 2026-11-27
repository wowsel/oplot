/** Plan 25: the rows of a land of the march and what they are built on — the road within a spot's reach. */
import { describe, expect, it } from 'vitest';
import {
  CHAIN_ROWS, KING_ONLY, LIMITS, MARCH_ROWS, STRATEGIES, TOWERS, TOWERS_ARROWS, TOWERS_CATAPULT, TOWERS_MIX, TOWERS_TAR, TROOPS,
  newHand, nextPurchase, playGame, postSquads, reachOf, roadWithin, sharesRoad, strategyOf, stretchesOf, takeStation, towerPlan, turnsNear,
} from '../../src/balance';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, dist, pointAt } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'serpentine');
const GREENFORD = createWorld(CONTENT, 'greenford');

describe('the road within a spot\'s reach', () => {
  it('is made of straight stretches, and a stretch two roads share is one', () => {
    const lengths = stretchesOf(WORLD).map((s) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y));
    // The first road's five, and the two of the second gate's that are its own.
    expect(lengths).toEqual([26, 4, 21, 4, 9, 26, 4]);
  });

  it('is counted from the building\'s walls, stretch by stretch, where two cells of a stretch or more are within reach', () => {
    // Inside the first turn: the stretch above, the turn itself and the stretch below, a cell and a half from its walls.
    expect(reachOf(WORLD, 'T2', 2.5).map((s) => s.id)).toEqual(['0.5,2.5-26.5,2.5', '26.5,2.5-26.5,6.5', '26.5,6.5-5.5,6.5']);
    expect(roadWithin(WORLD, 'T2', 2.5)).toBeCloseTo(13, 0);
    // Outside that turn, three and a half cells off: nothing within tar's reach, the turn within a shooter's.
    expect(reachOf(WORLD, 'T3', 2.5)).toHaveLength(0);
    expect(reachOf(WORLD, 'T3', 5.5).map((s) => s.id)).toEqual(['26.5,2.5-26.5,6.5']);
    expect(reachOf(WORLD, 'T3', 6.5)).toHaveLength(3);
    expect(() => reachOf(WORLD, 'nowhere', 3)).toThrow();
  });

  it('is shared by two spots that have the same piece of a stretch', () => {
    expect(sharesRoad(reachOf(WORLD, 'T4', 2.5), reachOf(WORLD, 'T6', 2.5))).toBe(true);   // the last stretch, from either side
    expect(sharesRoad(reachOf(WORLD, 'T2', 2.5), reachOf(WORLD, 'T4', 2.5))).toBe(false);  // the second stretch, at its two ends
  });

  it('has turns: the points where a road changes its direction, each once', () => {
    expect(turnsNear(WORLD, 'T3', 2, 6.5)).toEqual([{ x: 26.5, y: 2.5 }, { x: 26.5, y: 6.5 }]);
    expect(turnsNear(WORLD, 'T8', 2, 6.5)).toEqual([]);
  });

  it('gives the plan of towers of a land whose spots have parts of their own from its table, in the order they are built; of any other, by the rule of the road', () => {
    expect(towerPlan(WORLD)).toEqual({
      T1: 'arrowtower', T2: 'tartower', T3: 'catapult', T4: 'tartower', T5: 'catapult', T6: 'tartower', T7: 'catapult', T8: 'arrowtower', T9: 'arrowtower',
    });
    expect(Object.keys(towerPlan(WORLD))).toEqual(['T4', 'T5', 'T8', 'T2', 'T3', 'T6', 'T9', 'T7', 'T1']);
    expect(Object.values(towerPlan(GREENFORD)).every((v) => ['tartower', 'catapult', 'arrowtower'].includes(v))).toBe(true);
  });
});

describe('the rows of the march', () => {
  it('are rows by their names, and none of them is in the general list', () => {
    expect(MARCH_ROWS.map((s) => s.id)).toEqual(['towers-mix', 'towers-arrows', 'towers-tar', 'towers-catapult', 'troops', 'king-only']);
    for (const row of MARCH_ROWS) {
      expect(strategyOf(row.id)).toBe(row);
      expect(STRATEGIES.some((s) => s.id === row.id), row.id).toBe(false);
    }
    // The row of plan 12 is as it was.
    expect(strategyOf('towers')).toBe(TOWERS);
  });

  it('build what they are named for', () => {
    const built = (row: typeof TOWERS_MIX): Record<string, number> => {
      const s = createGame(WORLD, { seed: 1 });
      s.gold = 10_000;
      for (let cmd = nextPurchase(s, WORLD, row); cmd; cmd = nextPurchase(s, WORLD, row)) expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true });
      const out: Record<string, number> = {};
      for (const b of Object.values(s.buildings)) if (b.kind !== 'castle') out[b.variantId!] = (out[b.variantId!] ?? 0) + 1;
      return out;
    };
    expect(built(TOWERS_MIX)).toEqual({ tartower: 3, catapult: 3, arrowtower: 3, goldmine: 2, windmill: 2 });
    expect(built(TOWERS_ARROWS)).toEqual({ arrowtower: 9, goldmine: 2, windmill: 2 });
    expect(built(TOWERS_TAR)).toEqual({ tartower: 9, goldmine: 2, windmill: 2 });
    expect(built(TOWERS_CATAPULT)).toEqual({ catapult: 9, goldmine: 2, windmill: 2 });
    expect(built(TROOPS)).toEqual({ spearmen: 1, crossbowmen: 1, goldmine: 2, windmill: 2 });
    expect(built(KING_ONLY)).toEqual({});
    // Plan 33: the chain without a part has the same nine towers — the part's three spots take another kind — and both squads.
    const towersOf = (id: string): Record<string, number> => { const { goldmine: _g, windmill: _w, ...rest } = built(strategyOf(id)); return rest; };
    expect(CHAIN_ROWS.map((r) => r.id)).toEqual([
      'mix-notar-arrows', 'mix-notar-cat', 'mix-nocat-arrows', 'mix-nocat-tar', 'mix-noarrow-cat', 'mix-noarrow-tar',
      'towers-arrows-hold', 'towers-catapult-hold', 'towers-tar-bowmen', 'mix-noarrow-bowmen', 'mix-noarrow-citadel', 'first-chain',
    ]);
    // The first-timer builds the same nine towers by their places and one squad of shieldbearers.
    expect(towersOf('first-chain')).toEqual({ tartower: 3, catapult: 3, arrowtower: 3, shieldbearers: 1 });
    const squads = { shieldbearers: 1, spearmen: 1 };
    expect(towersOf('mix-notar-arrows')).toEqual({ arrowtower: 6, catapult: 3, ...squads });
    expect(towersOf('mix-notar-cat')).toEqual({ arrowtower: 3, catapult: 6, ...squads });
    expect(towersOf('mix-nocat-arrows')).toEqual({ arrowtower: 6, tartower: 3, ...squads });
    expect(towersOf('mix-nocat-tar')).toEqual({ arrowtower: 3, tartower: 6, ...squads });
    expect(towersOf('mix-noarrow-cat')).toEqual({ catapult: 6, tartower: 3, ...squads });
    expect(towersOf('mix-noarrow-tar')).toEqual({ catapult: 3, tartower: 6, ...squads });
    expect(towersOf('towers-arrows-hold')).toEqual({ arrowtower: 9, ...squads });
    expect(towersOf('towers-catapult-hold')).toEqual({ catapult: 9, ...squads });
    expect(towersOf('towers-tar-bowmen')).toEqual({ tartower: 9, bowmen: 2 });
    expect(towersOf('mix-noarrow-bowmen')).toEqual({ catapult: 6, tartower: 3, bowmen: 2 });
    expect(towersOf('mix-noarrow-citadel')).toEqual({ catapult: 6, tartower: 3, ...squads });
  });

  it('say so when the battle does not offer the variant they are about, instead of building nothing', () => {
    const s = createGame(GREENFORD, { seed: 1 });
    s.gold = 10_000;
    expect(() => nextPurchase(s, GREENFORD, TOWERS_TAR)).toThrow(/tartower is not on offer/);
    expect(nextPurchase(s, GREENFORD, TOWERS_ARROWS)).toMatchObject({ type: 'build', variantId: 'arrowtower' });
  });

  it('post every squad in the road\'s last stretch, the blades before the shooters, and the king at its end', () => {
    const s = createGame(WORLD, { seed: 1 });
    s.gold = 10_000;
    for (const [spotId, variantId] of [['BI1', 'spearmen'], ['BA1', 'bowmen']]) expect(applyCommand(s, WORLD, { type: 'build', spotId, variantId })).toEqual({ ok: true });
    const road = WORLD.lanes.get('northwest')!.track;
    expect(postSquads(s, WORLD)).toEqual([
      { type: 'squadHold', squads: ['BI1'], ...pointAt(road, road.length - 6) },
      { type: 'squadHold', squads: ['BA1'], ...pointAt(road, road.length - 2.5) },
    ]);
    for (const style of ['lane', 'reckless'] as const) {
      const hand = newHand(style, 3);
      takeStation(s, WORLD, hand);
      expect(dist(hand.station, pointAt(road, road.length)), style).toBeLessThan(1);
    }
  });

  it('play the land through: nothing built is lost, nobody is rescued from being stuck, the king does not fall', () => {
    for (const row of [TOWERS_MIX, TROOPS]) {
      const game = playGame(WORLD, row, 1, { ...LIMITS, loadout: { perks: [...CONTENT.economy.defaultLoadout!.perks], mutations: [] } });
      expect(game.nights.length, row.id).toBeGreaterThan(3);
      expect(game.nights.every((n) => n.result !== 'hung' && n.unstuck === 0 && n.kingFell === 0), row.id).toBe(true);
      // The night the castle falls counts the castle itself as lost.
      for (const n of game.nights.filter((x) => x.result === 'held')) expect({ lost: n.lost, unstuck: n.unstuck, kingFell: n.kingFell, hung: n.result === 'hung' }, `${row.id}, night ${n.night}`).toEqual({ lost: 0, unstuck: 0, kingFell: 0, hung: false });
    }
  }, 120_000);
});
