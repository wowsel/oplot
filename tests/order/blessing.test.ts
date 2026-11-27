/** Plan 27: the clerics' blessing — the normal damage of those near them goes through heavy armour as through light. */
import { describe, expect, it } from 'vitest';
import { KING_ID, damageUnit, type GameState, type UnitState } from '../../src/sim';
import { WORLD, night, post, run, squad } from './helpers';

// The clerics of T3 stand at (2.15, 10.15) and (2.85, 10.15); the spearmen of BI1 round (4.5, 8.5), within
// three cells of them; the bowmen and crossbowmen of BA2 round (4.5, 4.5), more than four cells away.
const blessed = (u: UnitState): boolean => u.effects.some((e) => e.kind === 'blessed');
const hit = (s: GameState, by: UnitState, target: UnitState, type: 'normal' | 'piercing' = 'normal'): number =>
  damageUnit(s, WORLD, target.id, 10, type, { unitId: by.id, via: 'attack' });

describe('the blessing of the clerics', () => {
  it('is on the soldiers and the king within four cells of a living cleric, and on nobody else — not on the clerics themselves', () => {
    const s = night(['T3:clerics', 'BI1:spearmen', 'BA2:bowmen']);
    const king = s.units.find((u) => u.id === KING_ID)!;
    run(s, 1 / 30);
    expect(squad(s, 'BI1').map(blessed)).toEqual([true, true, true, true]);
    expect(squad(s, 'BA2').map(blessed)).toEqual([false, false, false, false]);
    expect(squad(s, 'T3').map(blessed)).toEqual([false, false]);
    expect(blessed(king)).toBe(false);
    king.x = 3.5; king.y = 11.5;
    run(s, 1 / 30);
    expect(blessed(king)).toBe(true);
    // One blessing, however many bless.
    expect(squad(s, 'BI1')[0].effects.filter((e) => e.kind === 'blessed')).toHaveLength(1);
  });

  it('lets normal damage through heavy armour whole, and changes nothing else', () => {
    const s = night(['T3:clerics', 'BI1:spearmen', 'BA2:bowmen']);
    const armoured = post(s, 'armored', 20.5, 12.5), light = post(s, 'marauder', 21.5, 12.5);
    run(s, 1 / 30);
    const [near] = squad(s, 'BI1'), [far] = squad(s, 'BA2');
    expect(hit(s, near, armoured)).toBe(10);
    expect(hit(s, far, armoured)).toBe(6);
    expect(hit(s, near, light)).toBe(10);
    expect(hit(s, near, armoured, 'piercing')).toBe(13);
    // What burns or poisons is not a blow, whoever lit it.
    expect(damageUnit(s, WORLD, armoured.id, 10, 'normal', { unitId: near.id, via: 'effect' })).toBe(6);
    expect(damageUnit(s, WORLD, armoured.id, 10, 'normal', { spotId: 'T3', via: 'attack' })).toBe(6);
  });

  it('wears off a third of a second after the last cleric has fallen or the soldier has left', () => {
    const s = night(['T3:clerics', 'BI1:spearmen']);
    run(s, 1 / 30);
    const [a] = squad(s, 'BI1');
    for (const c of squad(s, 'T3')) c.hp = 0;
    run(s, 9 / 30);
    expect(blessed(a)).toBe(true);
    run(s, 2 / 30);
    expect(blessed(a)).toBe(false);
  });

  it('is in a blade\'s blow: a blessed spearman takes 8 off a latnik, one out of reach 4.8', () => {
    const blow = (withClerics: boolean): number => {
      const s = night(withClerics ? ['T3:clerics', 'BI1:spearmen'] : ['BI1:spearmen']);
      const e = post(s, 'armored', 4.5, 7.6);
      const hits = run(s, 3).filter((x) => x.type === 'unitHit' && x.unitId === e.id) as { amount: number }[];
      return hits[0].amount;
    };
    expect(blow(true)).toBeCloseTo(8);
    expect(blow(false)).toBeCloseTo(4.8);
  });
});
