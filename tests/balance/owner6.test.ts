/**
 * Plan 25, part В: the probe that plays the owner's first recorded game (87744dfe) — his purchases on
 * their days, his squads on his posts — so that a harder level can be measured against someone who
 * plays as he does and not against the bots' own builds, which he outplays by six free nights.
 */
import { describe, expect, it } from 'vitest';
import { LIMITS, OWNER6, contentPrint, playGame, readBattle, recordGame, strategyOf } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { createWorld } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const HIS = { perks: ['loan', 'royalBow', 'army', 'masons'], mutations: [] };
const META = { battleId: 'a'.repeat(32), clientId: 'b'.repeat(32), commit: 'test', content: contentPrint(CONTENT), difficulty: 'normal', startedAt: '', device: { w: 1, h: 1, touch: false } };

describe('the probe of the owner\'s recorded game', () => {
  it('is a row by its name', () => {
    expect(strategyOf('owner6')).toBe(OWNER6);
  });

  it('buys what he bought on the days he bought it, and nothing is refused', () => {
    const recorded = recordGame(WORLD, OWNER6, 1, { meta: META, loadout: HIS });
    expect(recorded.games[0].refused).toEqual([]);
    const r = readBattle(recorded.envelopes, CONTENT, contentPrint);
    const bought = (day: number): string[] => r.days[day - 1].purchases.map((p) => `${p.spotId} ${p.variantId ?? p.kind} ${p.level}`);
    expect(bought(1)).toEqual(['R2 goldmine 1', 'R1 goldmine 1', 'M1 granary 1', 'T3 arrowtower 1']);
    expect(bought(2)).toEqual(['T4 arrowtower 1', 'M2 granary 1']);
    expect(bought(3)).toEqual(['BI2 knights 1', 'BI1 knights 1']);
    // A night that goes a little worse than his leaves less gold: what a day's gold does not reach is bought on the next.
    expect(bought(4)[0]).toBe('castle court 2');
    expect([...bought(4), ...bought(5)]).toEqual(expect.arrayContaining(['BA2 infiltrators 1', 'R1 goldmine 2', 'R2 goldmine 2']));
    expect(bought(8)).toContain('castle court 3');
    // By the last night what he had, a level short here and there: the Royal Court at the third level, three towers, four squads.
    const last = recorded.envelopes.at(-1)!.log!.base.buildings;
    expect(last.castle).toMatchObject({ variantId: 'court', level: 3 });
    for (const spot of ['T1', 'T3', 'T4', 'BI1', 'BI2', 'BA1', 'BA2']) expect(last[spot].level, spot).toBeGreaterThanOrEqual(2);
  }, 120_000);

  it('posts its squads where his stood', () => {
    const recorded = recordGame(WORLD, OWNER6, 1, { meta: META, loadout: HIS, limits: { ...LIMITS, nights: 7 } });
    const r = readBattle(recorded.envelopes, CONTENT, contentPrint);
    const posts = (day: number): Record<string, string> => Object.fromEntries(r.days[day - 1].squads.map((s) => [s.spotId, `${s.mode} ${s.x.toFixed(1)},${s.y.toFixed(1)}`]));
    expect(posts(3)).toEqual({ BI1: 'hold 5.6,9.7', BI2: 'hold 26.0,9.8' });
    expect(posts(4)).toMatchObject({ BI1: 'hold 5.6,9.7', BI2: 'hold 26.0,9.8' });
    expect(posts(5).BA2).toBe('hold 15.7,6.8');
    expect(posts(7)).toEqual({ BI1: 'hold 5.6,9.7', BI2: 'hold 26.0,9.8', BA2: 'hold 14.3,6.6', BA1: 'hold 16.8,6.8' });
  }, 120_000);

  it('plays about as he played: wins, the king all but never falls, most nights cost nothing', () => {
    const costly = (n: { kingFell: number; lost: number; castleLost: number }): boolean => n.kingFell > 0 || n.lost > 0 || n.castleLost > 1e-9;
    const games = [1, 2, 3, 4, 5, 6].map((seed) => playGame(WORLD, OWNER6, seed, { ...LIMITS, loadout: HIS }));
    expect(games.every((g) => g.won)).toBe(true);
    const free = games.map((g) => g.nights.filter((n) => !costly(n)).length);
    // He had nine free nights of ten, 9950 points and no fall.
    expect(free.reduce((a, b) => a + b, 0) / games.length).toBeGreaterThanOrEqual(7);
    expect(games.reduce((a, g) => a + g.nights.reduce((b, n) => b + n.kingFell, 0), 0) / games.length).toBeLessThanOrEqual(1.5);
    expect(games.reduce((a, g) => a + g.score, 0) / games.length).toBeGreaterThan(9000);
  }, 240_000);
});
