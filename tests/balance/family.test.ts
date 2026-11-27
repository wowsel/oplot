/** Plan 13: a strategy played as a family of players, so that its share of wins is a smooth measure and not a threshold. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  GREEDY, RECKLESS, SAFE, SENSIBLE, STEADY, STRATEGIES, newHand, nextPurchase, ownOrder, playGame, playerOf, postSquads, worthIt,
  type Wish,
} from '../../src/balance';
import { applyCommand, createGame, createWorld, type GameState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const game = (gold: number): GameState => { const s = createGame(WORLD, { seed: 1 }); s.gold = gold; return s; };
const key = (w: Wish): string => `${w.spotId}:${w.level}`;

describe('a family of players', () => {
  it('is what the careless player\'s strategies are, and the sensible buying with the king behind his wall', () => {
    expect(STRATEGIES.filter((s) => s.family).map((s) => s.id).sort()).toEqual([GREEDY.id, RECKLESS.id, SAFE.id, STEADY.id].sort());
    // The one player who always plays the same stays as he was: the family behind the wall is a row of its own.
    expect(SENSIBLE.family).toBeUndefined();
    expect(STEADY).toMatchObject({ id: 'steady', king: SENSIBLE.king, family: true, wishes: SENSIBLE.wishes });
  });

  it('gives every seed its own player, the same one every time', () => {
    expect(playerOf(7)).toEqual(playerOf(7));
    const players = Array.from({ length: 200 }, (_, i) => playerOf(i + 1));
    expect(new Set(players.map((p) => p.reserve))).toEqual(new Set([0, 1, 2, 3]));
    for (const p of players) {
      expect(p.fickle).toBeGreaterThanOrEqual(0.15);
      expect(p.fickle).toBeLessThanOrEqual(0.45);
    }
  });

  it('buys the same things in an order of its own: a wish moves two places at most, and always the same way', () => {
    const wishes = RECKLESS.wishes(game(0), WORLD);
    let moved = 0;
    for (let seed = 1; seed <= 50; seed += 1) {
      const own = ownOrder(wishes, playerOf(seed));
      expect(own).toEqual(ownOrder(wishes, playerOf(seed)));
      expect(own.map(key).sort()).toEqual(wishes.map(key).sort());
      own.forEach((w, i) => expect(Math.abs(wishes.indexOf(w) - i)).toBeLessThanOrEqual(2));
      if (own.some((w, i) => w !== wishes[i])) moved += 1;
    }
    expect(moved).toBeGreaterThan(40);
  });

  it('keeps its reserve: nothing is bought that would leave less gold than that', () => {
    const s = game(16);
    for (let cmd = nextPurchase(s, WORLD, RECKLESS, 3); cmd; cmd = nextPurchase(s, WORLD, RECKLESS, 3)) {
      expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true });
      expect(s.gold).toBeGreaterThanOrEqual(3);
    }
    expect(s.gold).toBeLessThan(16);
  });

  it('sends its infantry out to the farms as often as its player is given to, and a lone player\'s hand always', () => {
    const s = game(1000);
    for (let cmd = nextPurchase(s, WORLD, RECKLESS); cmd && Object.keys(s.buildings).length < 12; cmd = nextPurchase(s, WORLD, RECKLESS)) applyCommand(s, WORLD, cmd);
    const out = (cmds: ReturnType<typeof postSquads>): number => cmds.filter((c) => c.type === 'squadHold').length;
    const always = out(postSquads(s, WORLD));
    expect(always).toBeGreaterThan(0);
    expect(out(postSquads(s, WORLD, newHand('reckless', 1)))).toBe(always);
    const hands = Array.from({ length: 60 }, (_, i) => newHand('reckless', i + 1, true));
    for (const h of hands) { expect(h.outward).toBeGreaterThanOrEqual(0); expect(h.outward).toBeLessThan(1); }
    const sent = hands.map((h) => out(postSquads(s, WORLD, h)));
    expect(Math.min(...sent)).toBe(0);
    expect(Math.max(...sent)).toBe(always);
  });

  it('plays a seed the same way twice', () => {
    const a = playGame(WORLD, RECKLESS, 3), b = playGame(WORLD, RECKLESS, 3);
    expect(a).toEqual(b);
    // Seed 3 is won now and goes all ten nights, not seven: two such battles do not fit the five seconds a test is given.
  }, 60_000);
});

describe('a farm bought late', () => {
  it('is not bought at all: a level that cannot pay for itself before the last night is left out', () => {
    const s = game(0);
    const nights = WORLD.land.nights.length;
    for (const [level, last] of [[1, nights - 3], [2, nights - 4], [3, nights - 5]] as const) {
      s.day = last;
      expect(worthIt(s, WORLD, level)).toBe(true);
      s.day = last + 1;
      expect(worthIt(s, WORLD, level)).toBe(false);
    }
    s.day = nights;
    const farms = (wishes: Wish[]): Wish[] => wishes.filter((w) => { const k = WORLD.spots.get(w.spotId)?.kind; return k === 'mill' || k === 'mine'; });
    // The opening mills stay on every list; no later farm and no farm's upgrade does.
    for (const strategy of [GREEDY, SAFE]) expect(farms(strategy.wishes(s, WORLD))).toEqual([]);
    expect(farms(RECKLESS.wishes(s, WORLD)).every((w) => w.level === 1 && WORLD.spots.get(w.spotId)!.kind === 'mill')).toBe(true);
  });
});
