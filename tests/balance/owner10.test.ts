/**
 * The probes that play the owner's two games on the serpentine of 2026-10-08 (cfafd6b7: «супер мега
 * изи»; d8643490: «EASY» — both perfect, on the land as it was), moved to the land of plan 33 by what
 * each purchase was for. They are the measure of that land: a person plays better than the bots' rows.
 */
import { describe, expect, it } from 'vitest';
import { LIMITS, NAMED_ROWS, OWNER10, OWNER10_LOADOUT, OWNER11, OWNER11_LOADOUT, contentPrint, readBattle, recordGame, strategyOf } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { createWorld } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'serpentine');
const META = { battleId: 'a'.repeat(32), clientId: 'b'.repeat(32), commit: 'test', content: contentPrint(CONTENT), difficulty: 'normal', startedAt: '', device: { w: 1, h: 1, touch: false } };
const loadout = (l: { perks: readonly string[]; mutations: readonly string[] }) => ({ perks: [...l.perks], mutations: [...l.mutations] });

describe('the probes of the owner\'s games on the serpentine', () => {
  it('are rows by their names, each with the loadout its game was played with', () => {
    expect(strategyOf('owner10')).toBe(OWNER10);
    expect(strategyOf('owner11')).toBe(OWNER11);
    for (const row of [OWNER10, OWNER11]) expect(NAMED_ROWS).toContain(row);
    expect(OWNER10_LOADOUT).toEqual({ perks: ['royalBow', 'banner', 'loan', 'stakes'], mutations: ['horde'] });
    expect(OWNER11_LOADOUT).toEqual({ perks: ['army', 'royalBow', 'loan', 'stakes'], mutations: ['horde', 'hardened'] });
  });

  it('the first buys what he bought on the days he bought it — tar inside the first turn, then inside the last — posts its shieldbearers in the road, and nothing is refused', () => {
    const recorded = recordGame(WORLD, OWNER10, 1, { meta: META, loadout: loadout(OWNER10_LOADOUT), limits: { ...LIMITS, nights: 4 } });
    expect(recorded.games[0].refused).toEqual([]);
    const r = readBattle(recorded.envelopes, CONTENT, contentPrint);
    const bought = (day: number): string[] => r.days[day - 1].purchases.map((p) => `${p.spotId} ${p.variantId ?? p.kind} ${p.level}`);
    expect(bought(1)).toEqual(['T2 tartower 1', 'R2 goldmine 1', 'R1 goldmine 1', 'M1 granary 1']);
    expect(bought(2)).toEqual(['BA1 shieldbearers 1', 'BI1 shieldbearers 1']);
    expect(bought(3)).toEqual(['M2 granary 1', 'T6 tartower 1']);
    expect(bought(4)).toEqual(['castle court 2', 'T2 tartower 2']);
    const posts = (day: number): Record<string, string> => Object.fromEntries(r.days[day - 1].squads.map((s) => [s.spotId, `${s.mode} ${s.x.toFixed(1)},${s.y.toFixed(1)}`]));
    expect(posts(2)).toEqual({ BI1: 'hold 26.0,14.5', BA1: 'hold 26.9,14.5' });
    expect(posts(3)).toEqual({ BI1: 'hold 9.5,14.5', BA1: 'hold 22.5,2.5' });
  }, 240_000);

  it('the second builds two tar towers in two days, and with nothing that shoots the land of plan 33 takes it on the second night', () => {
    const recorded = recordGame(WORLD, OWNER11, 1, { meta: META, loadout: loadout(OWNER11_LOADOUT), limits: { ...LIMITS, nights: 3 } });
    expect(recorded.games[0].refused).toEqual([]);
    const r = readBattle(recorded.envelopes, CONTENT, contentPrint);
    const bought = (day: number): string[] => r.days[day - 1].purchases.map((p) => `${p.spotId} ${p.variantId ?? p.kind} ${p.level}`);
    expect(bought(1)).toEqual(['R1 goldmine 1', 'R2 goldmine 1', 'T2 tartower 1', 'M1 granary 1']);
    expect(bought(2)).toEqual(['T6 tartower 1', 'M2 granary 1']);
    // Tar burns nobody here: two tar towers and the king do not hold the horde and the hardened.
    expect(recorded.games[0].won).toBe(false);
    expect(recorded.games[0].nights.length).toBeLessThanOrEqual(3);
    // The wishes of the third day are his crossbowmen, beside the first tar tower.
    const third = OWNER11.wishes({ day: 3 } as never, WORLD).map((w) => `${w.spotId} ${w.variantId} ${w.level}`);
    expect(third.slice(-2)).toEqual(['BI1 crossbowmen 1', 'BA1 crossbowmen 1']);
    expect(OWNER11.postsAt!({ day: 3 } as never, WORLD)).toEqual({ BI1: { x: 23.5, y: 3.6 }, BA1: { x: 9.5, y: 13.6 } });
  }, 240_000);
});
