/** Plan 15: «Страховка» — sturdier farms, and a fallen one still pays half. */
import { describe, expect, it } from 'vitest';
import { STR } from '../../src/content';
import { INSURANCE } from '../../src/content/perks/insurance';
import {
  CASTLE_SPOT, applyCommand, createGame, createWorld, damageBuilding, drainEvents, endNight, fallenIncomePct, incomeOf,
  type GameEvent, type GameState, type ModDef,
} from '../../src/sim';
import { PERK_CONTENT, WORLD, battle, quiet } from './fixtures';

const HIT = { via: 'effect' } as const;
type Income = Extract<GameEvent, { type: 'income' }>;
/** The night in which the named buildings fall, and its morning: what was paid, by spot. */
function morning(s: GameState, fallen: string[] = []): Record<string, Income> {
  quiet(s);
  for (const spotId of fallen) damageBuilding(s, WORLD, spotId, 1e9, HIT);
  drainEvents(s);
  endNight(s, WORLD);
  return Object.fromEntries(drainEvents(s).filter((e): e is Income => e.type === 'income').map((e) => [e.spotId, e]));
}

describe('«Страховка»', () => {
  it('gives mills and mines three tenths more health, and nothing else any', () => {
    const built: [string, string][] = [['M1', 'windmill'], ['R1', 'goldmine'], ['BI1', 'spearmen'], ['W1', 'wall']];
    const plain = battle([], built), s = battle(['insurance'], built);
    expect([s.buildings.M1.hp, s.buildings.R1.hp]).toEqual([195, 260]);
    for (const id of ['BI1', 'W1', CASTLE_SPOT]) expect(s.buildings[id].hp, id).toBe(plain.buildings[id].hp);
  });

  it('pays half, rounded down, for a mill that fell in the night; without the perk it pays nothing', () => {
    const plain = battle([], [['M1', 'windmill']]);
    expect(morning(plain, ['M1']).M1).toBeUndefined();
    for (const [level, pays] of [[1, 1], [2, 2], [3, 3]] as const) {
      const s = battle(['insurance'], [['M1', 'windmill']]);
      s.buildings.M1.level = level;
      expect(morning(s, ['M1']).M1, `level ${level}`).toEqual({ type: 'income', spotId: 'M1', amount: pays, fallen: true });
    }
  });

  it('pays a standing mill in full, with no mark', () => {
    const s = battle(['insurance'], [['M1', 'windmill']]);
    expect(morning(s).M1).toEqual({ type: 'income', spotId: 'M1', amount: 2 });
  });

  it('lets a fallen granary go on growing; without the perk it starts over', () => {
    const grown = (perks: string[]): number[] => {
      const s = battle(perks, [['M1', 'granary']]);
      morning(s); morning(s);
      const before = s.buildings.M1.growth;
      morning(s, ['M1']);
      return [before, s.buildings.M1.growth];
    };
    const [was, plainNow] = grown([]), [, kept] = grown(['insurance']);
    expect(plainNow).toBeLessThan(was);
    expect(kept).toBeGreaterThan(was);
  });

  it('gives way to a ruin: a building that stays in ruins pays nothing and loses its growth', () => {
    // The mine of the fixture stays in ruins when it falls.
    const s = battle(['insurance'], [['R1', 'goldmine']]);
    expect(morning(s, ['R1']).R1).toBeUndefined();
    expect(s.buildings.R1.ruined).toBe(true);
    const ruin: ModDef = { id: 'ruin', kind: 'mutation', flags: ['allBuildingsRuin'] };
    const world = createWorld({ ...PERK_CONTENT, mods: { ...PERK_CONTENT.mods, ruin } }, 'greenford');
    const g = createGame(world, { seed: 5, loadout: { perks: ['insurance'], mutations: ['ruin'] } });
    g.gold = 999;
    expect(applyCommand(g, world, { type: 'build', spotId: 'M1', variantId: 'granary' })).toEqual({ ok: true });
    g.buildings.M1.growth = 2;
    expect(applyCommand(g, world, { type: 'startNight' })).toEqual({ ok: true });
    g.spawns = [];
    damageBuilding(g, world, 'M1', 1e9, HIT);
    drainEvents(g);
    endNight(g, world);
    expect(drainEvents(g).some((e) => e.type === 'income' && e.spotId === 'M1')).toBe(false);
    expect(g.buildings.M1).toMatchObject({ ruined: true, growth: 0 });
  });

  it('is a share between nothing and all, whatever the modifiers add up to', () => {
    const more: ModDef = { id: 'more', kind: 'perk', stats: [{ stat: 'building.fallenIncomePct', op: 'add', value: 80 }] };
    const less: ModDef = { id: 'less', kind: 'perk', stats: [{ stat: 'building.fallenIncomePct', op: 'add', value: -500 }] };
    const world = createWorld({ ...PERK_CONTENT, mods: { ...PERK_CONTENT.mods, more, less } }, 'greenford');
    const share = (perks: string[]): number => {
      const g = createGame(world, { seed: 5, loadout: { perks, mutations: [] } });
      g.gold = 999;
      expect(applyCommand(g, world, { type: 'build', spotId: 'M1', variantId: 'windmill' })).toEqual({ ok: true });
      return fallenIncomePct(g, world, g.buildings.M1);
    };
    expect([share([]), share(['insurance']), share(['insurance', 'more']), share(['insurance', 'less'])]).toEqual([0, 50, 100, 0]);
  });

  it('pays nothing for a fallen barracks: the share is the farms\'', () => {
    const s = battle(['insurance'], [['BI1', 'spearmen'], ['M1', 'windmill']]);
    expect(fallenIncomePct(s, WORLD, s.buildings.BI1)).toBe(0);
    expect(incomeOf(s, WORLD, s.buildings.M1)).toBe(2);
  });

  it('says its numbers to the player', () => {
    expect(STR['perk.insurance.desc']).toContain(`на ${Math.round((INSURANCE.hpMul - 1) * 100)}% крепче`);
    expect(STR['perk.insurance.desc']).toContain('платят половину');
    expect(INSURANCE.fallenIncomePct).toBe(50);
  });
});
