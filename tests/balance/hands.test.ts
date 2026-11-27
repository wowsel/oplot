/** The hands of plan 13: the careless player's, and the bot's that no longer leaves the farms to the raiders. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { ALONE, RECKLESS, SENSIBLE, STRATEGIES, lead, newHand, playGame, takeStation, type Hand } from '../../src/balance';
import { applyCommand, createGame, createWorld, kingOf, spawnEnemy, type Command, type GameState, type UnitState, type World } from '../../src/sim';

const WORLD: World = createWorld(CONTENT, 'greenford');

/** A night nobody comes to by himself, the king's hand ready to look. */
function night(style: Hand['style'], build: [string, string][] = []): { s: GameState; hand: Hand } {
  const s = createGame(WORLD, { seed: 1 });
  s.gold = 999;
  for (const [spotId, variantId] of build) expect(applyCommand(s, WORLD, { type: 'build', spotId, variantId })).toEqual({ ok: true });
  const hand = newHand(style, 1);
  takeStation(s, WORLD, hand);
  expect(applyCommand(s, WORLD, { type: 'startNight' })).toEqual({ ok: true });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  s.tick = hand.every;
  return { s, hand };
}

function foe(s: GameState, kind: string, x: number, y: number): UnitState {
  const u = spawnEnemy(s, WORLD, kind, 'west');
  u.x = x; u.y = y;
  return u;
}

const moveOf = (cmds: Command[]) => cmds.find((c) => c.type === 'move') as Extract<Command, { type: 'move' }> | undefined;

describe('the reckless hand', () => {
  it('goes for the nearest enemy wherever it is, through his own wall, with enemies still to come', () => {
    const { s, hand } = night('reckless', [['W1', 'wall']]);
    const u = kingOf(s)!;
    u.x = 12.5; u.y = 9.5;                                // in the yard, behind the west wall
    foe(s, 'marauder', 4.5, 9.5);                         // far out in the west field
    const m = moveOf(lead(s, WORLD, hand))!;
    expect(m.x).toBeLessThan(-0.9);                       // straight west, through the wall
  });

  it('rushes whenever the rush is ready and an enemy is near, and strikes on from the reach of his blade', () => {
    const { s, hand } = night('reckless');
    const u = kingOf(s)!;
    u.x = 12.5; u.y = 9.5;
    foe(s, 'armored', 10.5, 9.5);
    expect(lead(s, WORLD, hand).map((c) => c.type)).toEqual(['move', 'ability']);
    s.king.abilityCooldown = 100;
    foe(s, 'armored', 11.4, 9.5);
    expect(lead(s, WORLD, hand)).toEqual([{ type: 'move', x: 0, y: 0 }]);
  });

  it('gives ground a step when badly hurt, and does not rush then', () => {
    const { s, hand } = night('reckless');
    const u = kingOf(s)!;
    u.x = 12.5; u.y = 9.5;
    u.hp = u.maxHp * 0.2;
    foe(s, 'marauder', 11.9, 9.5);
    const cmds = lead(s, WORLD, hand);
    expect(cmds.map((c) => c.type)).toEqual(['move']);
    expect(moveOf(cmds)!.x).toBeGreaterThan(0.9);         // away from the enemy to his west
  });

  it('plays whole battles without a refused command or a hung night, with the sensible buying and with none', () => {
    expect(STRATEGIES).toContain(RECKLESS);
    expect(STRATEGIES).toContain(ALONE);
    for (const strategy of [RECKLESS, ALONE]) {
      const g = playGame(WORLD, strategy, 3);
      expect(g.refused, strategy.id).toEqual([]);
      expect(g.nights.every((n) => n.result !== 'hung'), strategy.id).toBe(true);
    }
    expect(RECKLESS.wishes(createGame(WORLD, { seed: 1 }), WORLD)).toEqual(SENSIBLE.wishes(createGame(WORLD, { seed: 1 }), WORLD));
  });
});

describe('the hand that keeps a pass', () => {
  it('stays behind his wall while enemies beyond it only walk, and goes out for one that takes on a farm', () => {
    const { s, hand } = night('lane', [['W1', 'wall'], ['M1', 'windmill']]);
    const u = kingOf(s)!;
    u.x = hand.station.x; u.y = hand.station.y;
    const raider = foe(s, 'marauder', 7.5, 8.5);          // beyond the wall, beside the mill
    expect(lead(s, WORLD, hand)).toEqual([{ type: 'move', x: 0, y: 0 }]);
    raider.enemy!.targetSpot = 'M1';
    const m = moveOf(lead(s, WORLD, hand))!;
    expect(m.x).toBeLessThan(0);                          // west, out through the pass
    // Badly hurt, he leaves the farm to its fate and falls back.
    u.hp = u.maxHp * 0.2;
    const back = moveOf(lead(s, WORLD, hand))!;
    expect(back.x).toBeGreaterThan(0);
  });
});
