import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { DEFENCE, ECONOMY, OWNERLINE, SENSIBLE, STRATEGIES, busyGates, gateOf, nextPurchase, spotsOf, tonight, type Strategy } from '../../src/balance';
import { CASTLE_SPOT, applyCommand, createGame, createWorld, price, type GameState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const game = (gold: number): GameState => { const s = createGame(WORLD, { seed: 1 }); s.gold = gold; return s; };
const wants = (...wishes: [string, string, 1 | 2 | 3, number?][]): Strategy => ({
  id: 'test', title: 'test', king: 'castle',
  wishes: () => wishes.map(([spotId, variantId, level, spare]) => ({ spotId, variantId, level, spare })),
});
/** Buys until the strategy stops, and tells what was bought. */
function shop(s: GameState, strategy: Strategy): string[] {
  const bought: string[] = [];
  for (let cmd = nextPurchase(s, WORLD, strategy); cmd; cmd = nextPurchase(s, WORLD, strategy)) {
    expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true });
    bought.push(cmd.type === 'build' ? `${cmd.spotId}:${cmd.variantId}` : cmd.type === 'upgrade' ? `${cmd.spotId}+${cmd.variantId ?? ''}` : cmd.type === 'repair' ? `${cmd.spotId}!` : cmd.type);
    expect(bought.length).toBeLessThan(100);
  }
  return bought;
}

describe('a strategy\'s buying', () => {
  it('takes the wishes in their order and stops at the first one it cannot pay for', () => {
    const s = game(price(createGame(WORLD, { seed: 1 }), WORLD, 'mill', 1) + price(createGame(WORLD, { seed: 1 }), WORLD, 'wall', 1) + 1);
    expect(shop(s, wants(['M1', 'windmill', 1], ['W1', 'wall', 1], ['R1', 'goldmine', 1], ['T1', 'arrowtower', 1]))).toEqual(['M1:windmill', 'W1:wall']);
    expect(s.gold).toBe(1);                               // it saves for the mine rather than buying the tower it could pay for
  });

  it('keeps the spare gold a wish asks for', () => {
    const cost = price(game(0), WORLD, 'castle', 2);
    expect(shop(game(cost + 4), wants([CASTLE_SPOT, 'citadel', 2, 5]))).toEqual([]);
    expect(shop(game(cost + 5), wants([CASTLE_SPOT, 'citadel', 2, 5]))).toEqual([`${CASTLE_SPOT}+citadel`]);
  });

  it('raises a building one level at a time, never above the castle, and passes on to the next wish meanwhile', () => {
    const s = game(999);
    expect(shop(s, wants(['M1', 'windmill', 3], ['W1', 'wall', 1]))).toEqual(['M1:windmill', 'W1:wall']);
    expect(shop(s, wants(['M1', 'windmill', 3], [CASTLE_SPOT, 'court', 3]))).toEqual([`${CASTLE_SPOT}+court`, 'M1+', `${CASTLE_SPOT}+`, 'M1+']);
    expect(s.buildings.M1.level).toBe(3);
  });

  it('repairs a mine in ruins before anything else it wants of it', () => {
    const s = game(999);
    shop(s, wants(['R1', 'goldmine', 1]));
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    expect(shop(s, wants(['R1', 'goldmine', 1]))).toEqual(['R1!']);
    expect(s.buildings.R1.ruined).toBe(false);
  });

  describe('under the mutation that ruins every building', () => {
    const ruinous = (gold: number): GameState => { const s = createGame(WORLD, { seed: 1, loadout: { perks: [], mutations: ['costOfError'] } }); s.gold = gold; return s; };
    const all = wants(['M1', 'windmill', 1], ['R1', 'goldmine', 1], ['T1', 'arrowtower', 1], ['BI1', 'spearmen', 1], ['T2', 'arrowtower', 1]);
    const ruin = (s: GameState, ...ids: string[]): void => { for (const id of ids) Object.assign(s.buildings[id], { ruined: true, hp: 0 }); };

    it('raises the barracks and the towers first, in the order of the wishes, then buys, and the farms last', () => {
      const s = ruinous(999);
      shop(s, wants(['M1', 'windmill', 1], ['R1', 'goldmine', 1], ['T1', 'arrowtower', 1], ['BI1', 'spearmen', 1]));
      ruin(s, 'M1', 'R1', 'T1', 'BI1');
      s.gold = 999;
      expect(shop(s, all)).toEqual(['T1!', 'BI1!', 'T2:arrowtower', 'M1!', 'R1!']);
    });

    it('saves for a tower in ruins rather than buying something new', () => {
      const s = ruinous(999);
      shop(s, wants(['T1', 'arrowtower', 1]));
      ruin(s, 'T1');
      s.gold = 1;                                          // the tower is raised for two
      expect(shop(s, wants(['W1', 'wall', 1], ['T1', 'arrowtower', 1]))).toEqual([]);
      s.gold = 2;
      expect(shop(s, wants(['W1', 'wall', 1], ['T1', 'arrowtower', 1]))).toEqual(['T1!']);
    });

    it('is not how it buys without the mutation: a ruin waits for the gold that is left over', () => {
      const s = game(999);
      shop(s, wants(['R1', 'goldmine', 1]));
      ruin(s, 'R1');
      s.gold = 999;
      expect(shop(s, wants(['R1', 'goldmine', 1], ['T2', 'arrowtower', 1]))).toEqual(['T2:arrowtower', 'R1!']);
    });
  });

  it('passes over a wish for a spot the land does not have or a variant that is not open', () => {
    expect(shop(game(999), wants(['nowhere', 'wall', 1], ['T1', 'ballista', 1], ['W1', 'wall', 1]))).toEqual(['W1:wall']);
  });
});

describe('the strategies', () => {
  it('read the land: spots by their distance from the castle, lanes by the gates', () => {
    expect(spotsOf(WORLD, 'tower').map((s) => s.id)).toEqual(['T2', 'T1', 'T3', 'T4']);
    expect(spotsOf(WORLD, 'mine').map((s) => gateOf(WORLD, s))).toEqual(['west', 'east']);
    expect(gateOf(WORLD, WORLD.spots.get('BI2')!)).toBe('east');
  });

  it('read the scouts: who comes by which gate, the busiest gate first', () => {
    const s = game(0);
    expect(busyGates(s, WORLD)).toEqual(['west']);
    const first = WORLD.land.nights[0].reduce((sum, w) => sum + w.units.reduce((a, u) => a + u.count, 0), 0);
    expect(tonight(s, WORLD).get('west')).toEqual({ total: first, kinds: { marauder: first } });
    s.day = 5;
    expect(busyGates(s, WORLD)[0]).toBe('west');
    expect(busyGates(s, WORLD)).toContain('north');
  });

  it('never ask for what the simulation refuses: every wish of every strategy can be bought with enough gold', () => {
    for (const strategy of STRATEGIES) {
      const s = game(100000);
      // The owner's line wants each thing from its own day: on the last day it wants them all.
      if (strategy === OWNERLINE) s.day = WORLD.land.nights.length;
      const bought = shop(s, strategy);
      if (strategy.wishes(s, WORLD).length > 0) expect(bought.length, strategy.id).toBeGreaterThan(5);
      expect(nextPurchase(s, WORLD, strategy), strategy.id).toBeNull();
    }
  });

  it('buy what the design says: only farms and the castle for the economy, no farm for the defence, a mill, a wall and a barracks first for the sensible', () => {
    const kinds = (strategy: Strategy, gold: number): string[] => {
      const s = game(gold);
      shop(s, strategy);
      return Object.values(s.buildings).map((b) => b.kind);
    };
    expect(new Set(kinds(ECONOMY, 100000))).toEqual(new Set(['castle', 'mill', 'mine']));
    expect(new Set(kinds(DEFENCE, 100000))).toEqual(new Set(['castle', 'wall', 'infantry', 'archers', 'tower']));
    const first = game(price(game(0), WORLD, 'mill', 1) + price(game(0), WORLD, 'wall', 1) + price(game(0), WORLD, 'infantry', 1));
    expect(shop(first, SENSIBLE)).toEqual(['M2:windmill', 'W1:wall', 'BI1:shieldbearers']);
  });
});
