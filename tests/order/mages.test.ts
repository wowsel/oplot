/** Plan 27: a soldier's shot over an area, and the shot that turns an enemy into a sheep. */
import { describe, expect, it } from 'vitest';
import { KING_ID, addEffect, canBeSheep, damageUnit, drainEvents, muster, sheepify, speedOf, step, type GameState, type UnitState } from '../../src/sim';
import { WORLD, night, of, post, run, squad } from './helpers';

/** The night of one mage of T3: he stands at (2.15, 10.15), south of the west lane. */
function oneMage(): { s: GameState; mage: UnitState } {
  const s = night(['T3:mages']);
  const [mage, other] = squad(s, 'T3');
  other.hp = 0;
  step(s, WORLD);
  drainEvents(s);
  return { s, mage };
}

describe('a mage\'s bolt', () => {
  it('hits the one aimed at and every enemy within a cell of it, for 12 each, and nobody further', () => {
    const { s, mage } = oneMage();
    // Of equals in health he aims at the one nearest to the castle, which is to the east: `a`.
    const a = post(s, 'marauder', 4.2, 7.5), b = post(s, 'marauder', 3.5, 7.5), c = post(s, 'marauder', 2.5, 7.5);
    const events = run(s, 1);
    expect(of(events, 'unitShot')).toEqual([{ type: 'unitShot', unitId: mage.id, projectileId: expect.any(Number), targetId: a.id }]);
    expect(of(events, 'projectileLanded').map((e) => [...e.hitIds].sort())).toEqual([[a.id, b.id].sort()]);
    const hits = of(events, 'unitHit');
    expect(hits.map((h) => [h.unitId, h.amount]).sort()).toEqual([[a.id, 12], [b.id, 12]].sort());
    expect(hits.every((h) => h.source.unitId === mage.id && h.source.via === 'attack')).toBe(true);
    expect(c.hp).toBe(c.maxHp);
  });

  it('is loosed once in 2.4 seconds', () => {
    const { s } = oneMage();
    post(s, 'ram', 2.5, 7.5);
    expect(of(run(s, 9.5), 'unitShot')).toHaveLength(4);     // steps 1, 73, 145, 217
  });

  it('turns a marauder into a sheep with every third: the first two only hurt', () => {
    const { s, mage } = oneMage();
    const a = post(s, 'marauder', 2.5, 7.5);
    const two = run(s, 4.5);
    expect(of(two, 'unitShot')).toHaveLength(2);
    expect(of(two, 'unitSheeped')).toEqual([]);
    expect(mage.soldier!.shots).toBe(2);
    const third = run(s, 1.5);
    expect(of(third, 'unitShot')).toHaveLength(1);
    expect(of(third, 'unitSheeped')).toEqual([{ type: 'unitSheeped', unitId: a.id, ticks: 120 }]);
    expect(a.effects.filter((e) => e.kind === 'sheep')).toHaveLength(1);
    expect(a.kind).toBe('marauder');
    expect(mage.soldier!.shots).toBe(0);
    // The bolt that turned it hurt it as any other.
    expect(a.hp).toBe(a.maxHp - 36);
  });

  it('keeps the third back for an enemy in armour, shooting on, and spends it on the first one in light armour', () => {
    const { s, mage } = oneMage();
    const armoured = post(s, 'armored', 2.5, 7.5);
    const events = run(s, 9.5);
    expect(of(events, 'unitShot')).toHaveLength(4);
    expect(of(events, 'unitSheeped')).toEqual([]);
    expect(mage.soldier!.shots).toBe(2);
    armoured.hp = 0;
    const hound = post(s, 'hound', 2.5, 7.5);
    const next = run(s, 3);
    expect(of(next, 'unitSheeped').map((e) => e.unitId)).toEqual([hound.id]);
  });

  it('is not spent by two mages on one enemy: the second keeps his while the first one\'s is in the air or the enemy is a sheep', () => {
    const s = night(['T3:mages']);
    const [first, second] = squad(s, 'T3');
    first.soldier!.shots = 2;
    second.soldier!.shots = 2;
    const a = post(s, 'marauder', 2.5, 7.5);
    const events = run(s, 1);
    expect(of(events, 'unitShot')).toHaveLength(2);
    expect(of(events, 'unitSheeped')).toHaveLength(1);
    expect([first.soldier!.shots, second.soldier!.shots]).toEqual([0, 2]);
    // The enemy is a sheep for four seconds: the second mage's next bolt, 2.4 s on, is a plain one too.
    expect(of(run(s, 2), 'unitSheeped')).toEqual([]);
    expect(second.soldier!.shots).toBe(2);
    expect(a.effects.some((e) => e.kind === 'sheep')).toBe(true);
  });

  it('counts anew after the morning', () => {
    const { s, mage } = oneMage();
    mage.soldier!.shots = 2;
    muster(s, WORLD);
    expect(mage.soldier!.shots).toBe(0);
    // And nobody who does not count is given a count.
    const plain = night(['BA2:bowmen']);
    muster(plain, WORLD);
    expect(squad(plain, 'BA2').every((u) => !('shots' in u.soldier!))).toBe(true);
  });
});

describe('a sheep', () => {
  it('is an enemy in light armour only, alive, and not one already', () => {
    const s = night([]);
    const m = post(s, 'marauder', 2.5, 7.5), h = post(s, 'hound', 3.5, 7.5);
    const heavy = ['armored', 'ram', 'chief'].map((kind, i) => post(s, kind, 5.5 + i, 7.5));
    expect([m, h].map((u) => canBeSheep(WORLD, u))).toEqual([true, true]);
    expect(heavy.map((u) => canBeSheep(WORLD, u))).toEqual([false, false, false]);
    expect(canBeSheep(WORLD, s.units.find((u) => u.id === KING_ID)!)).toBe(false);
    for (const u of heavy) expect(sheepify(s, WORLD, u, 120, 0.5)).toBe(false);
    expect(sheepify(s, WORLD, m, 120, 0.5)).toBe(true);
    expect(sheepify(s, WORLD, m, 300, 0.5)).toBe(false);
    expect(m.effects).toEqual([{ kind: 'sheep', ticksLeft: 120, mul: 0.5 }]);
    expect(of(drainEvents(s), 'unitSheeped')).toEqual([{ type: 'unitSheeped', unitId: m.id, ticks: 120 }]);
  });

  it('walks at half its speed, and at half of what a slow-down leaves it', () => {
    const s = night([]);
    const m = post(s, 'marauder', 2.5, 7.5);
    m.speed = 1.6;
    sheepify(s, WORLD, m, 120, 0.5);
    expect(speedOf(m)).toBeCloseTo(0.8);
    addEffect(m, { kind: 'slow', ticksLeft: 30, mul: 0.5 });
    expect(speedOf(m)).toBeCloseTo(0.4);
    // It walks on, slower: 0.4 of a cell in a second.
    const x = m.x;
    run(s, 1);
    expect(Math.abs(m.x - x)).toBeCloseTo(0.4, 1);
  });

  it('does not strike, keeps the one it was after, and strikes at once when it is itself again — four seconds on', () => {
    const s = night([]);
    const king = s.units.find((u) => u.id === KING_ID)!;
    king.maxHp = king.hp = 100000;
    const m = post(s, 'marauder', 13.5, 12.6);
    const before = run(s, 1.5);
    expect(of(before, 'unitStruck').filter((e) => e.unitId === m.id).length).toBeGreaterThan(0);
    expect(m.enemy!.targetUnit).toBe(KING_ID);
    sheepify(s, WORLD, m, 120, 0.5);
    drainEvents(s);
    const hp = m.hp;
    const asSheep = run(s, 119 / 30);
    expect(of(asSheep, 'unitStruck').filter((e) => e.unitId === m.id)).toEqual([]);
    expect(of(asSheep, 'unitRestored')).toEqual([]);
    expect(m.attacking).toBe(false);
    expect(m.enemy!.targetUnit).toBe(KING_ID);
    // The king went on striking it all the while: it is hurt as before.
    expect(m.hp).toBeLessThan(hp);
    const back = run(s, 2 / 30);
    expect(of(back, 'unitRestored')).toEqual([{ type: 'unitRestored', unitId: m.id }]);
    expect(of(back, 'unitStruck').filter((e) => e.unitId === m.id)).toHaveLength(1);
    expect(m.effects.some((e) => e.kind === 'sheep')).toBe(false);
  });

  it('that falls is not restored', () => {
    const s = night([]);
    const m = post(s, 'marauder', 2.5, 7.5, 5);
    sheepify(s, WORLD, m, 30, 0.5);
    damageUnit(s, WORLD, m.id, 99, 'normal', { via: 'effect' });
    const events = run(s, 3);
    expect(of(events, 'unitDied').map((e) => e.unitId)).toEqual([m.id]);
    expect(of(events, 'unitRestored')).toEqual([]);
  });

  it('that stands at its target is not taken for stuck, as one that merely stands is', () => {
    const stuck = (sheep: boolean): { ticks: number; unstuck: number } => {
      const s = night([]);
      const m = post(s, 'marauder', 2.5, 7.5);
      if (sheep) sheepify(s, WORLD, m, 3000, 0.5);
      const events = run(s, 12);
      return { ticks: m.enemy!.stuckTicks, unstuck: of(events, 'unitUnstuck').length };
    };
    expect(stuck(true)).toEqual({ ticks: 0, unstuck: 0 });
    expect(stuck(false).unstuck).toBeGreaterThan(0);
  });
});
