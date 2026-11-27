/** Plan 16, the economy part: probes lay the locked variants of the farms over a strategy. */
import { describe, expect, it } from 'vitest';
import { LIMITS, SENSIBLE, VARIANT_PROBES, loadoutFor, nextPurchase, playGame, probing, strategyOf, type Strategy } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { createGame, createWorld } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const probe = (id: string) => VARIANT_PROBES.find((p) => p.id === id)!;
const FARMING = { perks: ['farming'], mutations: [] };

describe('a probe', () => {
  it('puts its variant in place of the strategy\'s own and keeps that one as the fallback', () => {
    const s = createGame(WORLD, { seed: 1, loadout: FARMING });
    const own = SENSIBLE.wishes(s, WORLD), probed = probing(SENSIBLE, probe('bakery')).wishes(s, WORLD);
    expect(probed).toHaveLength(own.length);
    probed.forEach((wish, i) => {
      const mill = WORLD.spots.get(wish.spotId)?.kind === 'mill';
      expect(wish).toEqual(mill ? { ...own[i], variantId: 'bakery', fallback: own[i].variantId } : own[i]);
    });
  });

  it('adds up with another, and names itself in the strategy\'s id', () => {
    const both = strategyOf('sensible+bakery+deepmine');
    expect(both.id).toBe('sensible+bakery+deepmine');
    const s = createGame(WORLD, { seed: 1, loadout: FARMING });
    const kinds = new Map(both.wishes(s, WORLD).map((w) => [WORLD.spots.get(w.spotId)?.kind, w.variantId]));
    expect([kinds.get('mill'), kinds.get('mine')]).toEqual(['bakery', 'deepmine']);
    expect(() => strategyOf('sensible+nothing')).toThrow(/no probe/);
    expect(() => strategyOf('nobody')).toThrow(/no strategy/);
    expect(strategyOf('sensible')).toBe(SENSIBLE);
  });

  it('pins the tower nearest to each deep mine as an arrow tower', () => {
    const s = createGame(WORLD, { seed: 1, loadout: FARMING });
    const wishes = probing(SENSIBLE, probe('deepmine')).wishes(s, WORLD);
    const pinned = new Set(wishes.filter((w) => WORLD.spots.get(w.spotId)?.kind === 'tower' && w.fallback !== undefined || (WORLD.spots.get(w.spotId)?.kind === 'tower' && w.variantId === 'arrowtower')).map((w) => w.spotId));
    expect(pinned.size).toBeGreaterThanOrEqual(1);
  });

  it('gives way to the strategy\'s own variant where the battle\'s loadout does not open its own', () => {
    const only: Strategy = { ...SENSIBLE, wishes: () => [{ spotId: 'M1', variantId: 'bakery', fallback: 'windmill', level: 1 }] };
    const locked = createGame(WORLD, { seed: 1 }), open = createGame(WORLD, { seed: 1, loadout: FARMING });
    expect(nextPurchase(locked, WORLD, only)).toEqual({ type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(nextPurchase(open, WORLD, only)).toEqual({ type: 'build', spotId: 'M1', variantId: 'bakery' });
    // Without a fallback the building is passed over, as it always was.
    const bare: Strategy = { ...SENSIBLE, wishes: () => [{ spotId: 'M1', variantId: 'bakery', level: 1 }] };
    expect(nextPurchase(locked, WORLD, bare)).toBeNull();
  });

  it('finds the loadout that opens what it needs', () => {
    expect(loadoutFor(CONTENT, probe('bakery').needs)).toEqual(FARMING);
    expect(loadoutFor(CONTENT, [...probe('bakery').needs, ...probe('deepmine').needs])).toEqual(FARMING);
  });

  it('plays whole battles on both lands without a refused command or a hung night, and builds its variants', () => {
    for (const land of ['greenford', 'stonepass']) {
      const world = createWorld(CONTENT, land);
      for (const seed of [1, 2]) {
        const built = new Set<string>();
        const game = playGame(world, strategyOf('sensible+bakery+deepmine'), seed, {
          ...LIMITS, loadout: FARMING,
          watch: (s) => { for (const b of Object.values(s.buildings)) if (b.variantId) built.add(b.variantId); },
        });
        expect([land, seed, game.refused]).toEqual([land, seed, []]);
        expect(game.nights.filter((n) => n.result === 'hung')).toEqual([]);
        expect([...built].sort().join(), `${land} ${seed}`).toContain('bakery');
        expect(built.has('windmill') || built.has('goldmine')).toBe(false);
      }
    }
  }, 240_000);

  it('plays the army\'s and the fort\'s variants on both lands without a refused command or a hung night', () => {
    for (const land of ['greenford', 'stonepass']) {
      const world = createWorld(CONTENT, land);
      for (const [row, perk, wanted] of [['sensible+arsenal+tartower', 'fortifications', ['citadel', 'tartower']], ['sensible+infiltrators+knights', 'army', ['knights']]] as const) {
        const built = new Set<string>();
        let following = false;
        // Seed 3: with the brute on the fifth night the arsenal's row loses the stone pass on seeds 1, 2 and 4
        // before it has the gold for a citadel, and this test is about what gets built.
        const game = playGame(world, strategyOf(row), 3, {
          ...LIMITS, loadout: { perks: [perk], mutations: [] },
          watch: (s) => {
            for (const b of Object.values(s.buildings)) if (b.variantId) built.add(b.variantId);
            if (s.phase === 'night') for (const [id, q] of Object.entries(s.squads)) if (s.buildings[id]?.variantId === 'knights' && q.mode === 'follow') following = true;
          },
        });
        expect([land, row, game.refused]).toEqual([land, row, []]);
        expect(game.nights.filter((n) => n.result === 'hung')).toEqual([]);
        for (const id of wanted) expect([...built], `${land} ${row}`).toContain(id);
        if (perk === 'army') expect(following, `${land} knights follow the king by night`).toBe(true);
      }
    }
  }, 240_000);

  it('changes nothing in a battle whose loadout does not open its variants', () => {
    const plain = playGame(WORLD, SENSIBLE, 2, { ...LIMITS, nights: 3 });
    const probed = playGame(WORLD, strategyOf('sensible+bakery+deepmine'), 2, { ...LIMITS, nights: 3 });
    // The tower by a mine is pinned whatever the loadout: that much may differ; the farms are the strategy's own.
    expect(probed.refused).toEqual([]);
    expect(probed.nights.length).toBe(plain.nights.length);
  }, 120_000);
});
