/** Plan 20a, part B: a bot that sees the rams, buys its bowmen for the nights at hand, and is one player whichever hand leads the king. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { LIMITS, RECKLESS, SCOUT, STEADY, lead, newHand, playGame, pressingRams, scouted, takeStation, type Hand } from '../../src/balance';
import { applyCommand, createGame, createWorld, kingOf, pointAt, spawnEnemy, type Command, type GameState, type UnitState, type World } from '../../src/sim';

const WORLD: World = createWorld(CONTENT, 'greenford');
const WEST = WORLD.lanes.get('west')!;

/** A night nobody comes to by himself, the king's hand ready to look. */
function night(style: Hand['style'], blind = false): { s: GameState; hand: Hand } {
  const s = createGame(WORLD, { seed: 1 });
  s.gold = 999;
  expect(applyCommand(s, WORLD, { type: 'build', spotId: WEST.def.wallSpotId!, variantId: 'wall' })).toEqual({ ok: true });
  const hand = newHand(style, 1, false, { blindToRams: blind });
  takeStation(s, WORLD, hand);
  expect(applyCommand(s, WORLD, { type: 'startNight' })).toEqual({ ok: true });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  s.tick = hand.every;
  return { s, hand };
}

/** An enemy of the west lane, this far along it. */
function foe(s: GameState, kind: string, progress: number): UnitState {
  const u = spawnEnemy(s, WORLD, kind, 'west');
  const p = pointAt(WEST.track, progress);
  u.x = p.x; u.y = p.y;
  u.enemy!.progress = progress;
  return u;
}

const moveOf = (cmds: Command[]) => cmds.find((c) => c.type === 'move') as Extract<Command, { type: 'move' }>;
/** Whether the king's step takes him nearer to the unit. */
const goesFor = (s: GameState, cmds: Command[], u: UnitState): boolean => {
  const king = kingOf(s)!, m = moveOf(cmds);
  return m.x * (u.x - king.x) + m.y * (u.y - king.y) > 0.5 * Math.hypot(u.x - king.x, u.y - king.y);
};

describe('a ram at the wall', () => {
  for (const style of ['reckless', 'lane'] as const) {
    it(`is what the ${style} hand goes for, past a marauder that is nearer`, () => {
      const { s, hand } = night(style);
      const king = kingOf(s)!;
      const far = pointAt(WEST.track, WEST.wallAt - 6);
      king.x = far.x; king.y = far.y;                            // out in the west field
      const ram = foe(s, 'ram', WEST.wallAt - 1);                 // at the wall, five cells from him
      const near = foe(s, 'marauder', WEST.wallAt - 8);           // two cells from him, the other way
      expect(pressingRams(s, WORLD)).toEqual([ram]);
      const cmds = lead(s, WORLD, hand);
      expect(goesFor(s, cmds, ram)).toBe(true);
      expect(goesFor(s, cmds, near)).toBe(false);
    });
  }

  it('is like any other enemy to a hand that is blind to rams: the marauder is nearer and is gone for', () => {
    const { s, hand } = night('reckless', true);
    const king = kingOf(s)!;
    const far = pointAt(WEST.track, WEST.wallAt - 6);
    king.x = far.x; king.y = far.y;
    foe(s, 'ram', WEST.wallAt - 1);
    const near = foe(s, 'marauder', WEST.wallAt - 8);
    expect(goesFor(s, lead(s, WORLD, hand), near)).toBe(true);
  });

  it('is not yet a ram at the wall while it is far out on its lane and has nothing to strike', () => {
    const { s, hand } = night('reckless');
    const king = kingOf(s)!;
    const far = pointAt(WEST.track, WEST.wallAt - 6);
    king.x = far.x; king.y = far.y;
    const ram = foe(s, 'ram', WEST.wallAt - 3);                 // three cells from him, the marauder two
    ram.enemy!.targetSpot = null;
    const near = foe(s, 'marauder', WEST.wallAt - 8);
    expect(pressingRams(s, WORLD)).toEqual([]);
    expect(goesFor(s, lead(s, WORLD, hand), near)).toBe(true);
    // The moment it picks a building to strike, it is the first target.
    ram.enemy!.targetSpot = WEST.def.wallSpotId!;
    expect(pressingRams(s, WORLD)).toEqual([ram]);
    s.tick += hand.every;
    expect(goesFor(s, lead(s, WORLD, hand), ram)).toBe(true);
  });

  it('does not draw a king who has fallen back to the castle badly hurt', () => {
    const { s, hand } = night('lane');
    const king = kingOf(s)!;
    king.hp = king.maxHp * 0.2;
    foe(s, 'ram', WEST.wallAt - 1);
    const cmds = lead(s, WORLD, hand);
    expect(hand.fellBack).toBe(true);
    const home = WORLD.land.kingStart;
    const m = moveOf(cmds);
    expect(m.x * (home.x - king.x) + m.y * (home.y - king.y)).toBeGreaterThanOrEqual(0);
  });
});

describe('the king\'s place for a night of rams', () => {
  const stationOn = (day: number, style: Hand['style'], seed: number, blind = false): string | null => {
    const s = createGame(WORLD, { seed });
    s.day = day;
    const hand = newHand(style, seed, true, { blindToRams: blind });
    takeStation(s, WORLD, hand);
    return hand.gateId;
  };
  const seeds = Array.from({ length: 30 }, (_, i) => i + 1);

  it('is the pass the most rams come through, and not any pass', () => {
    // Night 8: both rams come from the north. Night 10: both from the east.
    for (const style of ['reckless', 'lane'] as const) {
      expect(new Set(seeds.map((seed) => stationOn(8, style, seed)))).toEqual(new Set(['north']));
      expect(new Set(seeds.map((seed) => stationOn(10, style, seed)))).toEqual(new Set(['east']));
    }
    expect(new Set(seeds.map((seed) => stationOn(8, 'reckless', seed, true))).size).toBeGreaterThan(1);
  });

  it('is what it was on a night without rams', () => {
    for (const day of [1, 3, 5, 6]) {
      for (const style of ['reckless', 'lane'] as const) {
        expect(seeds.map((seed) => stationOn(day, style, seed))).toEqual(seeds.map((seed) => stationOn(day, style, seed, true)));
      }
    }
  });
});

describe('a battle without rams', () => {
  it('is played as it was before the hand knew them: the first six nights on three seeds', () => {
    // The squads' posts drawn as before (the stream of their own changes every battle of a family).
    for (const [strategy, seed] of [[RECKLESS, 1], [RECKLESS, 2], [STEADY, 3]] as const) {
      const now = playGame(WORLD, strategy, seed, { ...LIMITS, nights: 6, hand: { sharedStream: true } });
      const before = playGame(WORLD, strategy, seed, { ...LIMITS, nights: 6, hand: { sharedStream: true, blindToRams: true } });
      expect(now.nights.length).toBeGreaterThan(3);
      expect(now).toEqual(before);
    }
  }, 60_000);
});

describe('the bowmen', () => {
  const archers = WORLD.land.spots.find((x) => x.kind === 'archers')!;
  const firstNight = (kind: string): number => WORLD.land.nights.findIndex((n) => n.some((w) => w.units.some((u) => u.enemy === kind))) + 1;

  it('are bought with bolts the chosen number of nights before the first armour, and not a night earlier', () => {
    const armour = Math.min(firstNight('armored'), firstNight('ram'));
    expect(armour).toBe(4);
    // Two and three nights were measured; three was the better and is what the bot is frozen with.
    expect(SCOUT.nights).toBe(3);
    const s = createGame(WORLD, { seed: 1 });
    const first = armour - SCOUT.nights + 1;
    for (let day = 1; day <= WORLD.land.nights.length; day += 1) {
      s.day = day;
      const ahead = WORLD.land.nights.slice(day - 1, day - 1 + SCOUT.nights).some((n) => n.some((w) => w.units.some((u) => u.enemy === 'armored' || u.enemy === 'ram')));
      expect(scouted(s, WORLD, archers), `day ${day}`).toBe(ahead ? 'crossbowmen' : 'bowmen');
    }
    expect(first).toBe(2);
    s.day = first - 1;
    expect(scouted(s, WORLD, archers)).toBe('bowmen');
    s.day = first;
    expect(scouted(s, WORLD, archers)).toBe('crossbowmen');
  });
});

describe('how often a player\'s infantry goes out', () => {
  it('is the same for a seed whichever hand leads the king, and is not when drawn from the hand\'s own stream', () => {
    const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
    for (const seed of seeds) expect(newHand('reckless', seed, true).outward).toBe(newHand('lane', seed, true).outward);
    expect(seeds.some((seed) => newHand('reckless', seed, true, { sharedStream: true }).outward !== newHand('lane', seed, true, { sharedStream: true }).outward)).toBe(true);
    const all = seeds.map((seed) => newHand('lane', seed, true).outward);
    expect(Math.min(...all)).toBeLessThan(0.2);
    expect(Math.max(...all)).toBeGreaterThan(0.8);
    // A lone player's hand always sends them out.
    expect(newHand('lane', 1).outward).toBe(1);
  });
});
