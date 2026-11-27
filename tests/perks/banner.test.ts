/** Plan 15: «Знамя» — the soldiers near the king strike harder. */
import { describe, expect, it } from 'vitest';
import { STR } from '../../src/content';
import { BANNER } from '../../src/content/perks/banner';
import { CONTENT } from '../fixture';
import { KING_ID, blowDamage, damageUnit, drainEvents, kingOf, restoreKing, soldiersOf, step, type GameState, type UnitState } from '../../src/sim';
import { WORLD, foe, night } from './fixtures';

const BUILT: [string, string][] = [['BI1', 'spearmen'], ['BA1', 'bowmen'], ['T1', 'arrowtower']];
const SPEAR = CONTENT.units.spearman.attack, BOW = CONTENT.units.bowman.attack;
/** The king so many cells to the right of the soldier. */
function kingBeside(s: GameState, soldier: UnitState, cells: number): UnitState {
  const k = kingOf(s)!;
  k.x = soldier.x + cells; k.y = soldier.y;
  return k;
}
const spear = (s: GameState): UnitState => soldiersOf(s, 'BI1')[0];

describe('«Знамя»', () => {
  it('makes a soldier within four cells of the king strike a quarter harder, and not one a tenth further', () => {
    const s = night(['banner'], BUILT);
    const m = foe(s, 'marauder', 1, 1);
    kingBeside(s, spear(s), 3.9);
    expect(blowDamage(s, WORLD, spear(s), SPEAR, m)).toBe(SPEAR.damage * 1.25);
    kingBeside(s, spear(s), 4.1);
    expect(blowDamage(s, WORLD, spear(s), SPEAR, m)).toBe(SPEAR.damage);
  });

  it('is down while the king is fallen, and up again when he returns', () => {
    const s = night(['banner'], BUILT);
    const m = foe(s, 'marauder', 1, 1, 100000);
    m.speed = 0;
    kingBeside(s, spear(s), 1);
    damageUnit(s, WORLD, KING_ID, 1e9, 'normal', { via: 'effect' });
    step(s, WORLD);
    expect(kingOf(s)).toBeUndefined();
    expect(blowDamage(s, WORLD, spear(s), SPEAR, m)).toBe(SPEAR.damage);
    restoreKing(s, WORLD);
    kingBeside(s, spear(s), 1);
    expect(blowDamage(s, WORLD, spear(s), SPEAR, m)).toBe(SPEAR.damage * 1.25);
  });

  it('gives nothing to the king himself', () => {
    const s = night(['banner'], BUILT), plain = night([], BUILT);
    const m = foe(s, 'marauder', 1, 1), pm = foe(plain, 'marauder', 1, 1);
    expect(blowDamage(s, WORLD, kingOf(s)!, CONTENT.units.king.attack, m)).toBe(blowDamage(plain, WORLD, kingOf(plain)!, CONTENT.units.king.attack, pm));
  });

  it('multiplies with the spear\'s own bonus against the fast', () => {
    const s = night(['banner'], BUILT);
    const h = foe(s, 'hound', 1, 1);
    kingBeside(s, spear(s), 1);
    expect(blowDamage(s, WORLD, spear(s), SPEAR, h)).toBeCloseTo(SPEAR.damage * 1.5 * 1.25, 9);
  });

  it('is on the arrow of a bowman who shot beside the king, though the king has gone since; a tower\'s shot is as it was', () => {
    const s = night(['banner'], BUILT);
    const bowman = soldiersOf(s, 'BA1')[0];
    const king = kingBeside(s, bowman, 1);
    const m = foe(s, 'marauder', bowman.x - 3, bowman.y, 100000);
    m.speed = 0;
    drainEvents(s);
    for (let i = 0; i < 60 && !s.projectiles.some((p) => p.source.unitId === bowman.id); i += 1) step(s, WORLD);
    const arrow = s.projectiles.find((p) => p.source.unitId === bowman.id)!;
    expect(arrow.damage).toBe(BOW.damage * 1.25);
    // He goes away; the arrow keeps what it carries.
    king.x += 10;
    for (const p of s.projectiles) if (p.source.spotId === 'T1') expect(p.damage).toBe(12);
    expect(arrow.damage).toBe(BOW.damage * 1.25);
  });

  it('says its numbers to the player', () => {
    expect(STR['perk.banner.desc']).toContain(`в ${BANNER.radius} клетках`);
    expect(STR['perk.banner.desc']).toContain(`на ${Math.round((BANNER.mul - 1) * 100)}%`);
  });
});
