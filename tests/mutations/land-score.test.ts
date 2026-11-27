/**
 * A mutation's score by land. The scores were set by the rows of the first land; on another land a
 * mutation may cost nothing — «Орда» gave the mixed towers of the march +50% for no loss at all — so a
 * land may name its own, and everything asks one function.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  applyCommand, createGame, createWorld, drainEvents, endNight, mutationScorePct, offeredMutations, scoreBonusPct, type Content,
} from '../../src/sim';

const WITH: Content = {
  ...CONTENT,
  lands: { ...CONTENT.lands, greenford: { ...CONTENT.lands.greenford, mutationScore: { horde: 5 } } },
};

describe('a mutation\'s score on a land', () => {
  it('is the mutation\'s own where the land says nothing, and the land\'s where it names one', () => {
    expect(mutationScorePct(CONTENT, 'horde', 'greenford')).toBe(CONTENT.mods.horde.scorePct);
    expect(mutationScorePct(CONTENT, 'horde')).toBe(CONTENT.mods.horde.scorePct);
    expect(mutationScorePct(WITH, 'horde', 'greenford')).toBe(5);
    expect(mutationScorePct(WITH, 'hardened', 'greenford')).toBe(CONTENT.mods.hardened.scorePct);
    expect(mutationScorePct(WITH, 'horde', 'stonepass')).toBe(mutationScorePct(CONTENT, 'horde', 'stonepass'));
    // A perk, a mutation without a score, an unknown id: nothing.
    expect(mutationScorePct(CONTENT, 'loan', 'greenford')).toBe(0);
    expect(mutationScorePct(CONTENT, 'no-such', 'greenford')).toBe(0);
  });

  it('is what the loadout\'s bonus is summed from, with the land or without', () => {
    expect(scoreBonusPct(WITH, { mutations: ['horde', 'hardened'] }, 'greenford')).toBe(5 + CONTENT.mods.hardened.scorePct!);
    expect(scoreBonusPct(WITH, { mutations: ['horde', 'hardened'] })).toBe(CONTENT.mods.horde.scorePct! + CONTENT.mods.hardened.scorePct!);
  });

  it('is what a night\'s score is multiplied by: the land\'s, not the mutation\'s own', () => {
    const night = (content: Content): { score: number; held: number } => {
      const world = createWorld(content, 'greenford');
      const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['horde'] } });
      expect(applyCommand(s, world, { type: 'startNight' })).toEqual({ ok: true });
      s.spawns = [];
      drainEvents(s);
      endNight(s, world);
      return drainEvents(s).find((e) => e.type === 'nightEnded') as unknown as { score: number; held: number };
    };
    const plain = night(CONTENT), low = night(WITH);
    expect(low.held).toBe(plain.held);
    expect(plain.score).toBe(Math.round((plain.held * (100 + CONTENT.mods.horde.scorePct!)) / 100));
    expect(low.score).toBe(Math.round((low.held * 105) / 100));
    expect(low.score).toBeLessThan(plain.score);
  });
});

describe('the lands\' own scores', () => {
  it('are for mutations the land offers, in steps of five from 5 to 50 — never nothing', () => {
    for (const land of Object.values(CONTENT.lands)) {
      for (const [id, pct] of Object.entries(land.mutationScore ?? {})) {
        expect(offeredMutations(CONTENT, land.id), `${land.id}: ${id}`).toContain(id);
        expect(pct % 5, `${land.id}: ${id}`).toBe(0);
        expect(pct, `${land.id}: ${id}`).toBeGreaterThanOrEqual(5);
        expect(pct, `${land.id}: ${id}`).toBeLessThanOrEqual(50);
      }
    }
  });

  it('are those the rows gave on each land as it is (plan 34): every land prices what is cheap or dear there', () => {
    const of = (landId: string): Record<string, number> => Object.fromEntries(offeredMutations(CONTENT, landId).map((id) => [id, mutationScorePct(CONTENT, id, landId)]));
    expect(of('greenford')).toEqual({ horde: 50, hardened: 30, swift: 10, poverty: 50, fragileKing: 10, costOfError: 5 });
    expect(of('stonepass')).toEqual({ horde: 30, hardened: 10, swift: 30, poverty: 30, fragileKing: 5, costOfError: 5 });
    expect(of('serpentine')).toEqual({ horde: 10, hardened: 10, swift: 20, poverty: 50 });
  });
});
