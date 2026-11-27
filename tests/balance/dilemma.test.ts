/** Plan 13: the bots that show the dilemma of the economy, the squads they send out to the farms, and the ruins they raise last. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { GREEDY, RECKLESS, SAFE, STRATEGIES, boughtShare, nextPurchase, newHand, playGame, postSquads, takeStation, type Strategy } from '../../src/balance';
import { applyCommand, createGame, createWorld, type GameState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const game = (gold: number): GameState => { const s = createGame(WORLD, { seed: 1 }); s.gold = gold; return s; };

/** Buys until the strategy stops, and tells what was bought, spot by spot. */
function shop(s: GameState, strategy: Strategy): string[] {
  const bought: string[] = [];
  for (let cmd = nextPurchase(s, WORLD, strategy); cmd; cmd = nextPurchase(s, WORLD, strategy)) {
    expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true });
    bought.push(`${cmd.type}:${'spotId' in cmd ? cmd.spotId : ''}`);
    expect(bought.length).toBeLessThan(200);
  }
  return bought;
}
const kindOf = (entry: string): string => WORLD.spots.get(entry.split(':')[1])?.kind ?? 'castle';

describe('the greedy and the safe buying', () => {
  it('are played with the careless player\'s king, beside the balanced one', () => {
    expect(STRATEGIES).toContain(GREEDY);
    expect(STRATEGIES).toContain(SAFE);
    expect([GREEDY.king, SAFE.king, RECKLESS.king]).toEqual(['reckless', 'reckless', 'reckless']);
  });

  it('begin at the two ends: the greedy one with a farm, a wall and a squad and then every farm; the safe one with no farm at all', () => {
    const greedy = shop(game(60), GREEDY).filter((e) => e.startsWith('build')).map(kindOf);
    expect(greedy.slice(0, 3)).toEqual(['mill', 'wall', 'infantry']);
    expect(greedy.slice(3, 6).sort()).toEqual(['mill', 'mine', 'mine']);
    // 55 and not 60: the castle's second level is five cheaper since 2026-10-08, and with 60 the safe one got as far as its first farm.
    const safe = shop(game(55), SAFE).filter((e) => e.startsWith('build')).map(kindOf);
    expect(safe.filter((k) => k === 'mill' || k === 'mine')).toEqual([]);
    expect(safe.length).toBeGreaterThanOrEqual(10);
  });

  it('both want everything in the end, so that there is always something left to buy', () => {
    for (const strategy of [GREEDY, SAFE]) {
      const s = game(100_000);
      shop(s, strategy);
      expect(boughtShare(s, WORLD), strategy.id).toBe(1);
    }
  });

  it('write down what a battle bought and what it left unspent', () => {
    const record = playGame(WORLD, SAFE, 3);
    expect(record.bought).toBeGreaterThan(0);
    expect(record.bought).toBeLessThanOrEqual(1);
    expect(record.unspent).toBeCloseTo(record.goldLeft / (record.earned + CONTENT.economy.startGold), 6);
    expect(record.idleDays).toBe(0);
    expect(record.refused).toEqual([]);
  });
});

describe('a ruin', () => {
  const wants = (...wishes: [string, string, 1 | 2 | 3][]): Strategy => ({
    id: 'test', title: 'test', king: 'castle', wishes: () => wishes.map(([spotId, variantId, level]) => ({ spotId, variantId, level })),
  });
  const ruined = (gold: number): GameState => {
    const s = game(999);
    shop(s, wants(['R1', 'goldmine', 1]));
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    s.gold = gold;
    return s;
  };

  it('is raised with the gold that is left over: what is wanted after it is bought first', () => {
    const strategy = wants(['R1', 'goldmine', 1], ['W1', 'wall', 1], ['BI1', 'spearmen', 1]);
    expect(shop(ruined(999), strategy)).toEqual(['build:W1', 'build:BI1', 'repair:R1']);
    // Gold for the wall and the squad only: the ruin waits.
    const poor = ruined(CONTENT.buildings.wall.costs[0] + CONTENT.buildings.infantry.costs[0]);
    expect(shop(poor, strategy)).toEqual(['build:W1', 'build:BI1']);
    expect(poor.buildings.R1.ruined).toBe(true);
  });

  it('is raised rather than nothing when the next wish cannot be paid for', () => {
    const repair = Math.ceil(CONTENT.buildings.mine.costs[0] / 2);
    expect(shop(ruined(repair), wants(['R1', 'goldmine', 1], ['R2', 'goldmine', 1]))).toEqual(['repair:R1']);
  });
});

describe('the squads of a bot', () => {
  const built = (...spots: [string, string][]): GameState => {
    const s = game(999);
    for (const [spotId, variantId] of spots) expect(applyCommand(s, WORLD, { type: 'build', spotId, variantId })).toEqual({ ok: true });
    return s;
  };

  it('go out to the farm of their side when they are infantry, and stay behind the wall when they are bowmen', () => {
    const s = built(['BI1', 'spearmen'], ['BA2', 'bowmen'], ['R1', 'goldmine']);
    const orders = postSquads(s, WORLD);
    const out = orders.find((c) => c.type === 'squadHold');
    expect(out).toMatchObject({ type: 'squadHold', squads: ['BI1'] });
    // Beside the mine, on the side of the west gate.
    const mine = WORLD.spots.get('R1')!;
    expect(Math.abs((out as { x: number }).x - mine.x)).toBeLessThanOrEqual(3);
    expect((out as { x: number }).x).toBeLessThan(mine.x + 1);
    expect(orders).toContainEqual({ type: 'squadHome', squads: ['BA2'] });
    for (const cmd of orders) expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true });
  });

  it('stay home when their side has no farm, or only a ruin', () => {
    const s = built(['BI1', 'spearmen'], ['R2', 'goldmine']);
    expect(postSquads(s, WORLD)).toEqual([{ type: 'squadHome', squads: ['BI1'] }]);
    const west = built(['BI1', 'spearmen'], ['R1', 'goldmine']);
    west.buildings.R1.ruined = true;
    expect(postSquads(west, WORLD)).toEqual([{ type: 'squadHome', squads: ['BI1'] }]);
  });
});

describe('the careless player\'s hand', () => {
  it('takes a side for the night as it comes, and is not the same player twice', () => {
    const world = createWorld(CONTENT, 'greenford');
    const sides = new Set<string | null>(), cares = new Set<number>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const s = createGame(world, { seed });
      // The third night comes through two gates.
      s.day = 3;
      const hand = newHand('reckless', seed);
      takeStation(s, world, hand);
      sides.add(hand.gateId);
      cares.add(hand.careful);
      expect(hand.careful).toBeGreaterThanOrEqual(0.2);
      expect(hand.careful).toBeLessThanOrEqual(0.5);
    }
    expect([...sides].sort()).toEqual(['east', 'west']);
    expect(cares.size).toBeGreaterThan(10);
  });
});
