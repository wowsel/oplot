/** A squad whose health is given level by level in place of the unit's health times the squads' multiplier. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import type { Content } from '../../src/sim';
import { byLevel } from './levels';

describe('the health of a squad given level by level', () => {
  it('stands in place of the unit\'s health times the multiplier, and leaves the damage and the other squads alone', () => {
    const infantry = CONTENT.buildings.infantry;
    const content: Content = {
      ...CONTENT,
      buildings: {
        ...CONTENT.buildings,
        infantry: { ...infantry, variants: infantry.variants.map((v) => (v.id === 'spearmen' ? { ...v, squad: { ...v.squad!, hpByLevel: [50, 77.5, 200] } } : v)) },
      },
    };
    const plain = byLevel(CONTENT, 'BI1', 'spearmen');
    const given = byLevel(content, 'BI1', 'spearmen');
    const hp = CONTENT.units.spearman.hp;
    expect(plain.hp).toEqual(CONTENT.combat.squadLevelMul.map((mul) => Math.round(hp * mul)));
    expect(given.hp).toEqual([50, 78, 200]);
    expect(given.onField).toEqual([[50, 50, 50, 50], Array(5).fill(78), Array(6).fill(200)]);
    expect(given.damage).toEqual(plain.damage);
    expect(byLevel(content, 'BI1', 'shieldbearers')).toEqual(byLevel(CONTENT, 'BI1', 'shieldbearers'));
    expect(byLevel(content, 'BA1', 'bowmen')).toEqual(byLevel(CONTENT, 'BA1', 'bowmen'));
  });
});
