/**
 * The probe that plays the owner's game on the pass (05847c8e, 2026-10-08: army, royal bow, loan, order;
 * the horde and the hardened; ten clean nights — "очень фаново но тоже изи").
 */
import { describe, expect, it } from 'vitest';
import { LIMITS, NAMED_ROWS, OWNER12, OWNER13, OWNER14, contentPrint, readBattle, recordGame, strategyOf } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { createWorld } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'stonepass');
const HIS = { perks: ['army', 'royalBow', 'loan', 'order'], mutations: ['horde', 'hardened'] };
const META = { battleId: 'a'.repeat(32), clientId: 'b'.repeat(32), commit: 'test', content: contentPrint(CONTENT), difficulty: 'normal', startedAt: '', device: { w: 1, h: 1, touch: false } };

describe('the probe of the owner\'s game on the pass', () => {
  it('is a row by its name', () => {
    expect(strategyOf('owner12')).toBe(OWNER12);
    expect(NAMED_ROWS).toContain(OWNER12);
    expect(strategyOf('owner13')).toBe(OWNER13);
    expect(NAMED_ROWS).toContain(OWNER13);
    expect(strategyOf('owner14')).toBe(OWNER14);
    expect(NAMED_ROWS).toContain(OWNER14);
  });

  it('buys what he bought on the days he bought it, posts its squads where his stood, and nothing is refused', () => {
    const recorded = recordGame(WORLD, OWNER12, 1, { meta: META, loadout: HIS, limits: { ...LIMITS, nights: 6 } });
    expect(recorded.games[0].refused).toEqual([]);
    const r = readBattle(recorded.envelopes, CONTENT, contentPrint);
    const bought = (day: number): string[] => r.days[day - 1].purchases.map((p) => `${p.spotId} ${p.variantId ?? p.kind} ${p.level}`);
    expect(bought(1)).toEqual(['R1 goldmine 1', 'R2 goldmine 1', 'T3 mages 1', 'BI1 berserkers 1']);
    expect(bought(2)).toEqual(['M1 granary 1', 'T4 clerics 1']);
    expect(bought(3)).toEqual(['M2 granary 1', 'BI2 berserkers 1']);
    expect(bought(4)).toEqual(['T2 clerics 1']);
    expect(bought(5)).toEqual(['castle court 2', 'R1 goldmine 2']);
    expect(bought(6)).toEqual(['R2 goldmine 2', 'M2 granary 2', 'M1 granary 2', 'T5 mages 1', 'T1 mages 1']);
    const posts = (day: number): Record<string, string> => Object.fromEntries(r.days[day - 1].squads.map((s) => [s.spotId, `${s.mode} ${s.x.toFixed(1)},${s.y.toFixed(1)}`]));
    expect(posts(1)).toEqual({ BI1: 'hold 14.8,4.8', T3: 'hold 14.9,6.2' });
    expect(posts(2)).toEqual({ BI1: 'hold 27.4,15.4', T3: 'hold 26.4,15.6', T4: 'hold 25.1,16.3' });
    expect(posts(6)).toEqual({ BI1: 'hold 14.8,4.8', BI2: 'hold 26.6,15.7', T1: 'hold 7.4,15.4', T2: 'hold 25.2,16.2', T3: 'hold 13.9,5.4', T4: 'hold 14.8,6.2', T5: 'hold 7.8,17.4' });
  }, 240_000);

  // The other game, on the hard level (ce2e6570): mages alone, shieldbearers, no clerics.
  it('the game on the hard level buys what he bought there, and nothing is refused', () => {
    const hard = { perks: ['royalBow', 'loan', 'reserve', 'order'], mutations: ['horde'] };
    const recorded = recordGame(WORLD, OWNER13, 1, { meta: META, loadout: hard, limits: { ...LIMITS, nights: 5 } });
    expect(recorded.games[0].refused).toEqual([]);
    const r = readBattle(recorded.envelopes, CONTENT, contentPrint);
    const bought = (day: number): string[] => r.days[day - 1].purchases.map((p) => `${p.spotId} ${p.variantId ?? p.kind} ${p.level}`);
    expect(bought(1)).toEqual(['R1 goldmine 1', 'R2 goldmine 1', 'T3 mages 1']);
    expect(bought(3)).toEqual(['M2 granary 1', 'BI2 shieldbearers 1', 'BI1 shieldbearers 1']);
    expect(bought(5)).toEqual(['T3 mages 2', 'T2 mages 2', 'T4 mages 1']);
    const posts = (day: number): Record<string, string> => Object.fromEntries(r.days[day - 1].squads.map((s) => [s.spotId, `${s.mode} ${s.x.toFixed(1)},${s.y.toFixed(1)}`]));
    expect(posts(3)).toEqual({ BI1: 'hold 27.3,15.4', BI2: 'hold 14.8,5.0', T2: 'hold 15.2,6.8', T3: 'hold 25.2,15.4' });
  }, 240_000);
});
