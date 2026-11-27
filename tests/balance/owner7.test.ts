/**
 * The probe that plays the owner's game under the order (0d0a7c82, 2026-10-07: 10000 points, "супер
 * легко") — his purchases on their days, his squads on his posts — so that what made it easy can be
 * measured piece by piece, and a level can be judged against someone who plays as he does.
 */
import { describe, expect, it } from 'vitest';
import { LIMITS, OWNER7, OWNER7_CUTS, contentPrint, readBattle, recordGame, strategyOf } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { createWorld } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const HIS = { perks: ['loan', 'royalBow', 'army', 'order'], mutations: [] };
const META = { battleId: 'a'.repeat(32), clientId: 'b'.repeat(32), commit: 'test', content: contentPrint(CONTENT), difficulty: 'normal', startedAt: '', device: { w: 1, h: 1, touch: false } };

describe('the probe of the owner\'s game under the order', () => {
  it('is a row by its name, and so is each of its cuts', () => {
    expect(strategyOf('owner7')).toBe(OWNER7);
    expect(OWNER7_CUTS.map((s) => s.id)).toEqual(['owner7-noberserkers', 'owner7-noclerics', 'owner7-nomages', 'owner7-noarmy']);
    for (const cut of OWNER7_CUTS) expect(strategyOf(cut.id)).toBe(cut);
  });

  it('buys what he bought on the days he bought it, posts its squads where his stood, and nothing is refused', () => {
    const recorded = recordGame(WORLD, OWNER7, 1, { meta: META, loadout: HIS, limits: { ...LIMITS, nights: 6 } });
    expect(recorded.games[0].refused).toEqual([]);
    const r = readBattle(recorded.envelopes, CONTENT, contentPrint);
    const bought = (day: number): string[] => r.days[day - 1].purchases.map((p) => `${p.spotId} ${p.variantId ?? p.kind} ${p.level}`);
    expect(bought(1)).toEqual(['R1 goldmine 1', 'R2 goldmine 1', 'T3 mages 1']);
    expect(bought(2)).toEqual(['BI2 spearmen 1', 'M2 granary 1']);
    expect(bought(3)).toEqual(['M1 granary 1', 'BI1 berserkers 1', 'T2 clerics 1']);
    expect(bought(4)).toEqual(['castle court 2']);
    expect(bought(5)).toEqual(['W3 wall 1', 'W3 wall 2', 'T1 mages 1', 'BA1 infiltrators 1', 'BA2 bowmen 1']);
    const posts = (day: number): Record<string, string> => Object.fromEntries(r.days[day - 1].squads.map((s) => [s.spotId, `${s.mode} ${s.x.toFixed(1)},${s.y.toFixed(1)}`]));
    expect(posts(1)).toEqual({ T3: 'hold 7.0,9.6' });
    expect(posts(3)).toEqual({ BI1: 'hold 4.6,9.5', BI2: 'hold 26.6,9.9', T2: 'hold 6.5,9.7', T3: 'hold 25.3,8.6' });
    expect(posts(5)).toMatchObject({ BA1: 'hold 25.7,9.5', BA2: 'hold 5.8,10.1', T1: 'hold 14.5,6.5' });
  }, 120_000);

  it('leaves out of a cut the piece the cut names', () => {
    const last = (id: string): Record<string, string> => {
      const recorded = recordGame(WORLD, strategyOf(id), 1, { meta: META, loadout: HIS, limits: { ...LIMITS, nights: 6 } });
      expect(recorded.games[0].refused, id).toEqual([]);
      const b = recorded.envelopes.at(-1)!.log!.base.buildings;
      return Object.fromEntries(Object.entries(b).map(([spot, x]) => [spot, String((x as { variantId?: string | null }).variantId ?? '')]));
    };
    const whole = last('owner7');
    expect(whole).toMatchObject({ BI1: 'berserkers', T2: 'clerics', T3: 'mages', T1: 'mages', BA1: 'infiltrators' });
    // A cut leaves gold over or wants more, so later purchases may come a day sooner or later: only the piece is checked.
    expect(last('owner7-noberserkers')).toMatchObject({ BI1: 'shieldbearers', T2: 'clerics', T3: 'mages' });
    expect(last('owner7-noarmy')).toMatchObject({ BI1: 'berserkers', BA1: 'crossbowmen' });
    const noClerics = last('owner7-noclerics');
    expect(Object.values(noClerics)).not.toContain('clerics');
    expect(noClerics).toMatchObject({ BI1: 'berserkers', T3: 'mages', T1: 'mages' });
    const noMages = last('owner7-nomages');
    expect(Object.values(noMages)).not.toContain('mages');
    expect(noMages).toMatchObject({ BI1: 'berserkers', T2: 'clerics' });
  }, 240_000);
});
