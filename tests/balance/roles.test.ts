/** Plan 14b, task 8: the tool that measures the roles of the squads. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  LIMITS, OWNERLINE, OWNERMIXED, OWNERMIXED_SWAPPED, OWNERSPEARS, RECKLESS, ROLE_ROWS, STRATEGIES, farmHp, houndsAt, pairedMeans, playGame, postSquads, squadsInPlace, tally,
  type NightRecord,
} from '../../src/balance';
import { applyCommand, createGame, createWorld, type Command, type GameEvent, type GameState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const tell = (s: GameState, cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };
/** A day with the two mines and the two barracks of infantry of the mixed line. */
function mixedDay(day: number): GameState {
  const s = createGame(WORLD, { seed: 1 });
  s.gold = 999;
  for (const [spotId, variantId] of [['R1', 'goldmine'], ['R2', 'goldmine'], ['BI1', 'spearmen'], ['BI2', 'shieldbearers']]) tell(s, { type: 'build', spotId, variantId });
  s.day = day;
  return s;
}
const blank = (): NightRecord => ({ night: 1, result: 'held', seconds: 0, castle: 1, goldLeft: 0, income: 0, lost: 0, kingFell: 0, unstuck: 0, gap: 0, peak: 0, idle: 0, wallsFell: 0, buildingsLost: 0, yard: 0, yardPeak: 0, castleLost: 0, ramsCame: 0, ramsKilled: 0, farmsLost: 0, farmHpLost: 0 });

describe('the farms a night cost', () => {
  it('are the mills and mines among the fallen: a wall and a tower are not', () => {
    const s = createGame(WORLD, { seed: 1 });
    const night = blank();
    const fell = (spotId: string): GameEvent => ({ type: 'buildingDestroyed', spotId, source: { via: 'attack' } });
    s.events.push(fell('R1'), fell('W1'), fell('M2'), fell('T1'));
    tally(s, WORLD, night);
    expect(night).toMatchObject({ lost: 4, wallsFell: 1, farmsLost: 2 });
  });

  it('are written down night by night: none in a night without losses, never more than the buildings lost, and health goes before a farm does', () => {
    let nights = 0, withLoss = 0;
    for (const seed of [1, 2, 3]) {
      const game = playGame(WORLD, RECKLESS, seed);
      for (const n of game.nights) {
        nights += 1;
        expect(n.farmsLost).toBeGreaterThanOrEqual(0);
        expect(n.farmHpLost).toBeGreaterThanOrEqual(0);
        if (n.lost === 0) expect(n.farmsLost).toBe(0);
        if (n.result === 'held') expect(n.farmsLost!).toBeLessThanOrEqual(n.buildingsLost);
        if (n.farmsLost! > 0) { withLoss += 1; expect(n.farmHpLost!).toBeGreaterThan(0); }
      }
    }
    expect(nights).toBeGreaterThan(10);
    expect(withLoss).toBeGreaterThan(0);
  }, 120_000);

  it('the health of the farms is that of the mills and mines that stand', () => {
    const s = mixedDay(2);
    expect(farmHp(s, WORLD)).toBe(2 * CONTENT.buildings.mine.hp[0]);
    s.buildings.R1.hp = 0;
    expect(farmHp(s, WORLD)).toBe(CONTENT.buildings.mine.hp[0]);
  });
});

describe('the posts a strategy names', () => {
  const held = (cmds: Command[], spotId: string) => cmds.find((c) => c.type === 'squadHold' && c.squads[0] === spotId) as Extract<Command, { type: 'squadHold' }> | undefined;

  it('send a squad to the farm of the gate named, in place of its own side\'s', () => {
    const s = mixedDay(3);
    const own = postSquads(s, WORLD);
    const named = postSquads(s, WORLD, undefined, { BI1: 'east' });
    // BI1 lives on the west side: by itself it goes to the west mine, named east it goes to the east one.
    expect(held(own, 'BI1')!.x).toBeLessThan(10);
    expect(held(named, 'BI1')!.x).toBeGreaterThan(20);
    expect(held(named, 'BI2')).toEqual(held(own, 'BI2'));
    expect(postSquads(s, WORLD, undefined, {})).toEqual(own);
  });

  it('of the mixed line put the spearmen where the hounds come and the shieldbearers at the other farm; swapped, the other way round', () => {
    // The third night: eight hounds from the east, none from the west.
    const s = mixedDay(3);
    expect([houndsAt(s, WORLD, 'west'), houndsAt(s, WORLD, 'east')]).toEqual([0, 8]);
    expect(OWNERMIXED.posts!(s, WORLD)).toEqual({ BI1: 'east', BI2: 'west' });
    expect(OWNERMIXED_SWAPPED.posts!(s, WORLD)).toEqual({ BI1: 'west', BI2: 'east' });
    // The first night has no hounds at all: everyone on his own side.
    const first = mixedDay(1);
    expect(OWNERMIXED.posts!(first, WORLD)).toEqual({});
    expect(OWNERMIXED_SWAPPED.posts!(first, WORLD)).toEqual({});
    // No barracks yet, or one farm side only: nothing to post.
    expect(OWNERMIXED.posts!(createGame(WORLD, { seed: 1 }), WORLD)).toEqual({});
    s.buildings.R2.ruined = true;
    expect(OWNERMIXED.posts!(s, WORLD)).toEqual({});
  });

  it('are waited for: the night of a strategy with posts begins with its squads in place', () => {
    const begun: boolean[] = [];
    let was = 'day';
    const game = playGame(WORLD, OWNERMIXED, 4, {
      ...LIMITS, nights: 5,
      watch: (s, w) => { if (s.phase === 'night' && was === 'day') begun.push(squadsInPlace(s, w)); was = s.phase; },
    });
    expect(game.refused).toEqual([]);
    expect(begun).toHaveLength(5);
    expect(begun).toEqual([true, true, true, true, true]);
  }, 120_000);

  it('leave a strategy without them as it was: the same battle with and without an empty word', () => {
    const plain = playGame(WORLD, OWNERLINE, 2, { ...LIMITS, nights: 4 });
    expect(OWNERLINE.posts).toBeUndefined();
    expect(playGame(WORLD, { ...OWNERLINE, posts: undefined }, 2, { ...LIMITS, nights: 4 })).toEqual(plain);
  }, 120_000);
});

describe('the lines of the roles', () => {
  it('buy as the owner did, but for the infantry of the two barracks', () => {
    const s = createGame(WORLD, { seed: 1 });
    s.day = 10;
    const infantry = (id: string, spot: string) => [...new Set(ROLE_ROWS.find((r) => r.id === id)!.wishes(s, WORLD).filter((w) => w.spotId === spot).map((w) => w.variantId))];
    expect([infantry('ownerline', 'BI1'), infantry('ownerline', 'BI2')]).toEqual([['shieldbearers'], ['shieldbearers']]);
    expect([infantry('ownerspears', 'BI1'), infantry('ownerspears', 'BI2')]).toEqual([['spearmen'], ['spearmen']]);
    expect([infantry('ownermixed', 'BI1'), infantry('ownermixed', 'BI2')]).toEqual([['spearmen'], ['shieldbearers']]);
    expect([infantry('ownermixed-swapped', 'BI1'), infantry('ownermixed-swapped', 'BI2')]).toEqual([['spearmen'], ['shieldbearers']]);
    const rest = (id: string) => ROLE_ROWS.find((r) => r.id === id)!.wishes(s, WORLD).filter((w) => w.spotId !== 'BI1' && w.spotId !== 'BI2');
    for (const id of ['ownerspears', 'ownermixed', 'ownermixed-swapped']) expect(rest(id)).toEqual(rest('ownerline'));
    expect(OWNERSPEARS.posts).toBeUndefined();
  });

  it('are in no general report', () => {
    for (const id of ['ownerspears', 'ownermixed', 'ownermixed-swapped']) expect(STRATEGIES.some((st) => st.id === id)).toBe(false);
    expect(ROLE_ROWS.map((r) => r.id)).toEqual(['ownerline', 'ownerspears', 'ownermixed', 'ownermixed-swapped', 'reckless', 'steady', 'greedy', 'safe']);
  });
});

describe('the mean of the differences of two rows in pairs', () => {
  it('is the mean and its error', () => {
    const p = pairedMeans([3, 5, 4, 8], [1, 5, 2, 4]);
    // The differences are 2, 0, 2, 4: mean 2, variance 8/3, error sqrt(8/3/4).
    expect(p.n).toBe(4);
    expect(p.delta).toBe(2);
    expect(p.se).toBeCloseTo(Math.sqrt(8 / 3 / 4), 12);
    expect(pairedMeans([], [])).toEqual({ n: 0, delta: 0, se: 0 });
    expect(pairedMeans([1, 1], [1, 1])).toEqual({ n: 2, delta: 0, se: 0 });
    expect(() => pairedMeans([1], [1, 2])).toThrow(/1 games against 2/);
  });
});
