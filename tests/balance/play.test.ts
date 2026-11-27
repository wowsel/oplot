import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { KITE, LIMITS, PASSIVE, SENSIBLE, STRATEGIES, lead, newHand, playGame, takeStation, towards } from '../../src/balance';
import { applyCommand, createGame, createWorld, kingOf, spawnsOf, type World } from '../../src/sim';

const WORLD: World = createWorld(CONTENT, 'greenford');

describe('a game played by a bot', () => {
  it('is written down night by night, and is the same when played again', () => {
    const a = playGame(WORLD, PASSIVE, 7);
    expect(a).toMatchObject({ strategy: 'passive', seed: 7, refused: [] });
    expect(a.nights.length).toBe(a.won ? 10 : a.survived + 1);
    expect(a.nights[0]).toMatchObject({ night: 1, result: 'held', goldLeft: CONTENT.economy.startGold, income: CONTENT.economy.castleIncome[0] });
    expect(a.nights[0].seconds).toBeGreaterThan(10);
    expect(a.earned).toBe(a.nights.reduce((sum, n) => sum + n.income, 0));
    expect(a.nights.at(-1)!.result).toBe(a.won ? 'held' : 'lost');
    expect(playGame(WORLD, PASSIVE, 7)).toEqual(a);
  });

  it('differs from seed to seed: the hand that leads the king is not the same twice', () => {
    const hands = [1, 2, 3, 4, 5, 6].map((seed) => newHand('lane', seed));
    expect(new Set(hands.map((h) => h.every)).size).toBeGreaterThan(1);
    for (const h of hands) expect(h.every).toBeGreaterThanOrEqual(4);
    const lengths = [1, 2, 3, 4, 5, 6].map((seed) => playGame(WORLD, SENSIBLE, seed, { ...LIMITS, nights: 2 }).nights[1]?.seconds);
    expect(new Set(lengths).size).toBeGreaterThan(1);
  });

  it('is never refused a command and never hangs, whatever the strategy', () => {
    for (const strategy of STRATEGIES) {
      const g = playGame(WORLD, strategy, 3);
      expect(g.refused, strategy.id).toEqual([]);
      expect(g.nights.every((n) => n.result !== 'hung'), strategy.id).toBe(true);
    }
    }, 30_000);

  it('gives up a night that does not end as hung', () => {
    const g = playGame(WORLD, PASSIVE, 1, { nightSec: 5, walkSec: 1 });
    expect(g.nights).toHaveLength(1);
    expect(g.nights[0]).toMatchObject({ result: 'hung', seconds: 5 });
    expect(g.survived).toBe(0);
  });
});

describe('the hand that leads the king', () => {
  it('waits by the castle or inside the pass of the busiest lane, never on the same spot', () => {
    const s = createGame(WORLD, { seed: 1 });
    const castle = newHand('castle', 1), lane = newHand('lane', 1);
    takeStation(s, WORLD, castle);
    takeStation(s, WORLD, lane);
    expect(castle.gateId).toBeNull();
    expect(Math.hypot(castle.station.x - WORLD.land.kingStart.x, castle.station.y - WORLD.land.kingStart.y)).toBeLessThan(0.75);
    expect(lane.gateId).toBe('west');
    expect(lane.station.x).toBeGreaterThan(11);           // east of the west wall (column 10): inside the yard
    expect(lane.station.x).toBeLessThan(13.5);
    const other = newHand('lane', 2);
    takeStation(s, WORLD, other);
    expect(other.station).not.toEqual(lane.station);
  });

  it('walks round what stands in the way', () => {
    const s = createGame(WORLD, { seed: 1 });
    const u = kingOf(s)!;
    u.x = 9.5; u.y = 12.5;                                // in the west field, south of the pass
    const dir = towards(s, WORLD, u, { x: 12.5, y: 12.5 }); // straight east is a rock
    expect(dir.y).toBeLessThan(0);                        // so the way is north, to the pass
  });

  it('tells the king nothing while he is down, and stops him when nobody is left', () => {
    const s = createGame(WORLD, { seed: 1 });
    const hand = newHand('kite', 1);
    takeStation(s, WORLD, hand);
    expect(applyCommand(s, WORLD, { type: 'startNight' })).toEqual({ ok: true });
    s.tick = hand.every;
    expect(lead(s, WORLD, hand)).toEqual([{ type: 'move', x: 0, y: 0 }]);
    s.units = s.units.filter((u) => u.side !== 'ally');
    expect(lead(s, WORLD, hand)).toEqual([]);
    expect(playGame(WORLD, KITE, 1).refused).toEqual([]);
  });
});

describe('the tuned numbers of the first land', () => {
  it('make ten nights the simulation takes, the first one marauders from the west alone, in packs', () => {
    const s = createGame(WORLD, { seed: 1 });
    for (let day = 1; day <= 10; day += 1) {
      const spawns = spawnsOf(WORLD, WORLD.land.nights[day - 1]);
      expect(spawns.length, `night ${day}`).toBeGreaterThan(0);
      expect(spawns.length, `night ${day}`).toBeLessThanOrEqual(CONTENT.combat.maxNightEnemies);
    }
    expect(WORLD.land.nights).toHaveLength(CONTENT.economy.nights);
    const first = spawnsOf(WORLD, WORLD.land.nights[0]);
    expect(new Set(first.map((x) => `${x.gateId} ${x.enemy}`))).toEqual(new Set(['west marauder']));
    // A real small fight, not a trickle: three groups, the first at once.
    expect(first.length).toBeGreaterThanOrEqual(8);
    expect(first[0].atTick).toBe(0);
    expect(first.filter((x) => x.atTick === 0)).toHaveLength(3);
    expect(s.gold).toBe(CONTENT.economy.startGold);
  });
});
