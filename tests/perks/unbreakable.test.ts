/** Plan 15, design 11.3: «Несокрушимый» — the king rises instead of falling, throws the enemies back and strikes double. */
import { describe, expect, it } from 'vitest';
import { STR } from '../../src/content';
import { UNBREAKABLE } from '../../src/content/perks/unbreakable';
import { CONTENT } from '../fixture';
import {
  KING_ID, blowDamage, damageUnit, dist, drainEvents, endNight, fromSave, kingOf, soldierId, step, toSave,
  type GameState, type UnitState,
} from '../../src/sim';
import { PERK_CONTENT, WORLD, battle, foe, night, quiet } from './fixtures';

const HIT = { via: 'effect' } as const;
const FULL = CONTENT.units.king.hp;
const BLADE = CONTENT.units.king.attack;
function kingAt(s: GameState, x = 13, y = 13): UnitState {
  const u = kingOf(s)!;
  u.x = x; u.y = y;
  return u;
}
const deadly = (s: GameState): number => damageUnit(s, WORLD, KING_ID, 1e9, 'normal', HIT);
const steps = (s: GameState, n: number): void => { for (let i = 0; i < n; i += 1) step(s, WORLD); };

describe('«Несокрушимый»: the rescue', () => {
  it('leaves the king half his health in place of a fall, and says so where he stands', () => {
    const s = night(['unbreakable']);
    const king = kingAt(s);
    king.hp = 30;
    drainEvents(s);
    deadly(s);
    expect(king.hp).toBe(FULL * 0.5);
    const events = drainEvents(s);
    expect(events.filter((e) => e.type === 'modTriggered')).toEqual([{ type: 'modTriggered', modId: 'unbreakable', x: 13, y: 13 }]);
    expect(events.some((e) => e.type === 'unitDied' || e.type === 'kingFell' || e.type === 'abilityUsed')).toBe(false);
    step(s, WORLD);
    expect(s.king).toMatchObject({ onField: true, fallsTonight: 0, dash: null });
    expect(drainEvents(s).some((e) => e.type === 'kingFell')).toBe(false);
  });

  it('keeps him from every hurt for a second and a half, and not a step longer', () => {
    const s = night(['unbreakable']);
    const king = kingAt(s);
    deadly(s);
    for (let i = 0; i < 45; i += 1) {
      expect(damageUnit(s, WORLD, KING_ID, 10, 'normal', HIT), `step ${i}`).toBe(0);
      step(s, WORLD);
    }
    expect(damageUnit(s, WORLD, KING_ID, 10, 'normal', HIT)).toBe(10);
    expect(king.hp).toBe(FULL * 0.5 - 10);
  });

  it('comes once a night: a second deadly blow fells him; the next night it comes again', () => {
    const s = night(['unbreakable']);
    kingAt(s);
    deadly(s);
    steps(s, 50);
    deadly(s);
    step(s, WORLD);
    expect(kingOf(s)).toBeUndefined();
    expect(s.king.fallsTonight).toBe(1);
    endNight(s, WORLD);
    quiet(s);
    const king = kingAt(s);
    deadly(s);
    expect(king.hp).toBe(FULL * 0.5);
  });

  it('is not spent by a blow that does not kill, and saves neither a soldier nor an enemy', () => {
    const s = quiet(battle(['unbreakable'], [['BI1', 'spearmen']]));
    kingAt(s);
    damageUnit(s, WORLD, KING_ID, 10, 'normal', HIT);
    expect(s.modState.unbreakable).toEqual({ usedOnDay: 0, usedTick: 0, blast: false });
    const m = foe(s, 'marauder', 2, 12, 5);
    damageUnit(s, WORLD, m.id, 1e9, 'normal', HIT);
    damageUnit(s, WORLD, soldierId(WORLD, 'BI1', 0), 1e9, 'normal', HIT);
    expect(m.hp).toBe(0);
    expect(s.units.find((u) => u.id === soldierId(WORLD, 'BI1', 0))!.hp).toBe(0);
    expect(s.modState.unbreakable).toEqual({ usedOnDay: 0, usedTick: 0, blast: false });
  });

  it('leaves half of what the bow leaves him: 75 of 150', () => {
    const s = night(['royalBow', 'loan']);
    expect(kingOf(s)!.maxHp).toBe(FULL * 0.75);
    const both = night(['unbreakable']);
    // The two are of one group and cannot stand together; the half is of the health he has.
    const king = kingAt(both);
    king.maxHp = 150;
    deadly(both);
    expect(king.hp).toBe(75);
  });
});

describe('«Несокрушимый»: the rising', () => {
  it('throws back the enemies within two and a half cells, about two cells, and nobody further off', () => {
    const s = night(['unbreakable']);
    const king = kingAt(s);
    const near = foe(s, 'marauder', 14, 13, 100000), far = foe(s, 'marauder', 13, 16.2, 100000);
    near.speed = 0; far.speed = 0;
    deadly(s);
    step(s, WORLD);
    expect(near.effects.some((e) => e.kind === 'knockback')).toBe(true);
    expect(far.effects.some((e) => e.kind === 'knockback')).toBe(false);
    steps(s, 12);
    expect(dist(king, near)).toBeGreaterThan(1 + UNBREAKABLE.blastPush - 0.3);
    expect([far.x, far.y]).toEqual([13, 16.2]);
    expect(s.modState.unbreakable).toMatchObject({ blast: false });
  });

  it('makes his blows twice as hard for three seconds, and no longer', () => {
    const s = night(['unbreakable']);
    const king = kingAt(s);
    const m = foe(s, 'marauder', 2, 12, 100000);
    m.speed = 0;
    expect(blowDamage(s, WORLD, king, BLADE, m)).toBe(BLADE.damage);
    deadly(s);
    expect(blowDamage(s, WORLD, king, BLADE, m)).toBe(BLADE.damage * 2);
    steps(s, 89);
    expect(blowDamage(s, WORLD, king, BLADE, m)).toBe(BLADE.damage * 2);
    step(s, WORLD);
    expect(blowDamage(s, WORLD, king, BLADE, m)).toBe(BLADE.damage);
  });

  it('gives the fury to nobody but the king', () => {
    const s = quiet(battle(['unbreakable'], [['BI1', 'spearmen']]));
    kingAt(s);
    const m = foe(s, 'marauder', 2, 12, 100000);
    deadly(s);
    const soldier = s.units.find((u) => u.id === soldierId(WORLD, 'BI1', 0))!;
    expect(blowDamage(s, WORLD, soldier, CONTENT.units.spearman.attack, m)).toBe(CONTENT.units.spearman.attack.damage);
  });

  it('has no fury on the next night at the same step', () => {
    const s = night(['unbreakable']);
    kingAt(s);
    steps(s, 5);
    deadly(s);
    endNight(s, WORLD);
    quiet(s);
    const king = kingAt(s);
    const m = foe(s, 'marauder', 2, 12, 100000);
    steps(s, 6);
    expect(blowDamage(s, WORLD, king, BLADE, m)).toBe(BLADE.damage);
  });
});

describe('«Несокрушимый»: its cell', () => {
  it('lives through a save and a load; a spoilt one is refused', () => {
    const s = night(['unbreakable']);
    kingAt(s);
    steps(s, 7);
    deadly(s);
    expect(s.modState.unbreakable).toEqual({ usedOnDay: 1, usedTick: 7, blast: true });
    endNight(s, WORLD);
    expect(s.modState.unbreakable).toEqual({ usedOnDay: 1, usedTick: 0, blast: false });
    const save = JSON.parse(JSON.stringify(toSave(s, WORLD)));
    expect(fromSave(save, PERK_CONTENT)!.modState.unbreakable).toEqual({ usedOnDay: 1, usedTick: 0, blast: false });
    expect(fromSave({ ...save, modState: { unbreakable: { usedOnDay: -1, usedTick: 0, blast: false } } }, PERK_CONTENT)).toBeNull();
    expect(fromSave({ ...save, modState: { unbreakable: { usedOnDay: 1, usedTick: 0 } } }, PERK_CONTENT)).toBeNull();
    expect(fromSave({ ...save, modState: { unbreakable: { usedOnDay: 1, usedTick: 0, blast: 1 } } }, PERK_CONTENT)).toBeNull();
  });

  it('says its numbers to the player', () => {
    const text = STR['perk.unbreakable.desc'];
    expect(text).toContain('половиной здоровья');
    expect(text).toContain('полторы секунды');
    expect(text).toContain(`${UNBREAKABLE.furySec} секунды бьёт вдвое`);
    expect([UNBREAKABLE.keepShare, UNBREAKABLE.graceSec, UNBREAKABLE.furyMul]).toEqual([0.5, 1.5, 2]);
  });
});
