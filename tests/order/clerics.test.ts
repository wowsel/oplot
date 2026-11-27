/** Plan 27: the soldiers who mend. */
import { describe, expect, it } from 'vitest';
import { KING_ID, drainEvents, healUnit, step, type GameState, type UnitState } from '../../src/sim';
import { WORLD, night, of, post, run, squad } from './helpers';

// The clerics of T3 stand at (2.15, 10.15) and (2.85, 10.15); the spearmen of BI1 round (4.5, 8.5), within
// three cells of them; the bowmen of BA2 round (4.5, 4.5), more than four cells away.
const BUILT = ['T3:clerics', 'BI1:spearmen', 'BA2:bowmen'];
const hurt = (u: UnitState, hp: number): UnitState => { u.hp = hp; return u; };
const one = (s: GameState): GameState => { step(s, WORLD); return s; };

describe('a cleric', () => {
  it('gives 6 health, once in a second and a half, to the one of the player\'s near him who has lost the largest share', () => {
    const s = night(BUILT);
    const [c0, c1] = squad(s, 'T3');
    const [a, b] = squad(s, 'BI1');
    hurt(a, 10); hurt(b, 40);
    const first = of(run(s, 1 / 30), 'unitHealed');
    // Both go for the most hurt, the second after the first has mended him.
    expect(first).toEqual([
      { type: 'unitHealed', unitId: a.id, amount: 6, source: { unitId: c0.id, via: 'attack' } },
      { type: 'unitHealed', unitId: a.id, amount: 6, source: { unitId: c1.id, via: 'attack' } },
    ]);
    expect([a.hp, b.hp]).toEqual([22, 40]);
    expect(of(run(s, 44 / 30), 'unitHealed')).toEqual([]);
    expect(of(run(s, 1 / 30), 'unitHealed')).toHaveLength(2);
    expect(a.hp).toBe(34);
    // 34 of 70 is still the larger loss for the first cleric; for the second the two are level, and
    // of equals the one who stands earlier in the list of units is mended.
    run(s, 1.5);
    expect([a.hp, b.hp]).toEqual([46, 40]);
    run(s, 1.5);
    expect([a.hp, b.hp]).toEqual([52, 46]);
  });

  it('never gives more than is missing, and stays ready while everybody near is whole', () => {
    const s = night(BUILT);
    const [c0, c1] = squad(s, 'T3');
    const [a] = squad(s, 'BI1');
    hurt(a, 67);
    expect(of(run(s, 1 / 30), 'unitHealed')).toEqual([{ type: 'unitHealed', unitId: a.id, amount: 3, source: { unitId: c0.id, via: 'attack' } }]);
    expect(a.hp).toBe(70);
    // The second had nobody left to mend: he is ready the moment somebody is hurt.
    expect(c1.cooldown).toBe(0);
    run(s, 0.5);
    hurt(a, 50);
    expect(of(run(s, 1 / 30), 'unitHealed').map((e) => e.source.unitId)).toEqual([c1.id]);
  });

  it('mends the others before his own kind and himself, and his own kind when nobody else is hurt', () => {
    const s = night(BUILT);
    const [c0, c1] = squad(s, 'T3');
    const [a] = squad(s, 'BI1');
    hurt(c0, 5); hurt(c1, 5); hurt(a, 69);
    expect(of(run(s, 1 / 30), 'unitHealed').map((e) => [e.unitId, e.amount])).toEqual([[a.id, 1], [c0.id, 6]]);
    run(s, 1.5);
    // 11 of 30 against 5 of 30: the first mends the second, and the second, the two being level, the first.
    expect([c0.hp, c1.hp]).toEqual([17, 11]);
  });

  it('does not reach further than four cells, mends the king as anybody, and does not raise the fallen', () => {
    const s = night(BUILT);
    const [far] = squad(s, 'BA2');
    hurt(far, 1);
    expect(of(run(s, 2), 'unitHealed')).toEqual([]);
    const king = s.units.find((u) => u.id === KING_ID)!;
    king.x = 3.5; king.y = 11.5;
    hurt(king, 50);
    expect(of(run(s, 1 / 30), 'unitHealed').map((e) => [e.unitId, e.amount])).toEqual([[KING_ID, 6], [KING_ID, 6]]);
    const [a] = squad(s, 'BI1');
    a.hp = 0;
    expect(healUnit(s, a.id, 6, { via: 'effect' })).toBe(0);
    expect(a.hp).toBe(0);
  });

  it('mends by the level of his house: 6, 7.5 and 9', () => {
    for (const [level, amount] of [[1, 6], [2, 7.5], [3, 9]] as const) {
      const s = night(BUILT, ['order'], level);
      const [a] = squad(s, 'BI1');
      hurt(a, 1);
      expect(of(run(s, 1 / 30), 'unitHealed').map((e) => e.amount)).toEqual(Array(level === 3 ? 3 : 2).fill(amount));
    }
  });

  it('is not made stronger by what makes blows harder', () => {
    const s = night(BUILT, ['order', 'double']);
    const [a] = squad(s, 'BI1');
    hurt(a, 1);
    expect(of(run(s, 1 / 30), 'unitHealed').map((e) => e.amount)).toEqual([6, 6]);
  });

  it('goes for no enemy and strikes nobody: he keeps to his place', () => {
    const s = night(['T3:clerics']);
    const places = squad(s, 'T3').map((u) => [u.x, u.y]);
    post(s, 'ram', 2.5, 8.6);
    const events = run(s, 3);
    expect(of(events, 'unitStruck')).toEqual([]);
    expect(of(events, 'unitShot')).toEqual([]);
    expect(squad(s, 'T3').map((u) => [u.x, u.y])).toEqual(places);
    expect(squad(s, 'T3').every((u) => !u.attacking && u.soldier!.targetUnit === null)).toBe(true);
  });

  it('walks back to his place, as a shooter does, and mends on the way', () => {
    const s = night(BUILT);
    const [c0] = squad(s, 'T3');
    const [a] = squad(s, 'BI1');
    c0.x = 2.15; c0.y = 11.5;
    hurt(a, 1);
    one(s);
    expect(of(drainEvents(s), 'unitHealed').length).toBe(2);
    run(s, 2);
    expect([Math.round(c0.x * 100) / 100, Math.round(c0.y * 100) / 100]).toEqual([2.15, 10.15]);
  });
});
