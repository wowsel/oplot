/** The health of the game's squads, level by level. */
import { describe, expect, it } from 'vitest';
import { CONTENT as GAME } from '../../src/content';
import { byLevel } from '../squads/levels';

describe('the squads of the game', () => {
  const mul = GAME.combat.squadLevelMul;
  const own = (unit: string): number[] => mul.map((m) => Math.round(GAME.units[unit].hp * m));

  it('shieldbearers of a first-level barracks have a fifth less health; the second and the third level are as they were', () => {
    const shields = byLevel(GAME, 'BI1', 'shieldbearers');
    expect(own('shieldbearer')).toEqual([288, 360, 432]);
    expect(shields.hp).toEqual([230, 360, 432]);
    expect(shields.hp[0] / 288).toBeCloseTo(0.8, 2);
    // A squad alive at the first level has the health of the second the moment its barracks is raised.
    expect(shields.onField).toEqual([Array(3).fill(230), Array(4).fill(360), Array(5).fill(432)]);
    expect(shields.damage).toEqual(mul.map((m) => GAME.units.shieldbearer.attack.damage * m));
    expect(GAME.units.shieldbearer).toMatchObject({ hp: 288, taunt: 3.5 });
  });

  it('the spearmen, the bowmen and the crossbowmen have the health they had', () => {
    expect(byLevel(GAME, 'BI1', 'spearmen').hp).toEqual([126, 158, 189]);
    expect(byLevel(GAME, 'BI1', 'spearmen').hp).toEqual(own('spearman'));
    expect(byLevel(GAME, 'BA1', 'bowmen').hp).toEqual(own('bowman'));
    expect(byLevel(GAME, 'BA1', 'crossbowmen').hp).toEqual(own('crossbowman'));
    for (const b of Object.values(GAME.buildings)) {
      for (const v of b.variants) expect(v.squad?.hpByLevel !== undefined, v.id).toBe(v.id === 'shieldbearers');
    }
  });
});
