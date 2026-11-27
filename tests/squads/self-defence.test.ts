/** A soldier away from his post answers the enemy that is after one of his own, right beside him. */
import { describe, expect, it } from 'vitest';
import type { GameState, UnitState } from '../../src/sim';
import { hitsOn, nightWith, post, run, squad } from './helpers';

/** A spearman of BI1 alone on the west road at (4.5, 8.5), his squad's post six cells north of him. */
function onTheWay(): { s: GameState; a: UnitState } {
  const s = nightWith(['BI1:spearmen']);
  const [a, ...others] = squad(s, 'BI1');
  s.units = s.units.filter((u) => !others.includes(u));
  s.squads.BI1.post = { x: 4.5, y: 2.5 };
  a.x = 4.5; a.y = 8.5;
  return { s, a };
}

describe('a blade far from its post', () => {
  it('strikes back at a raider that has come for it, though the raider is out of the squad\'s leash', () => {
    const { s, a } = onTheWay();
    const m = post(s, 'marauder', 4.5, 7.6);
    m.maxHp = m.hp = 1000;
    const events = run(s, 3);
    expect(m.enemy!.targetUnit).toBe(a.id);
    expect(hitsOn(events, a.id).length).toBeGreaterThan(0);
    expect(a.soldier!.targetUnit).toBe(m.id);
    expect(hitsOn(events, m.id).length).toBeGreaterThanOrEqual(2);
  });

  it('helps one of its own who is set upon beside it', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a, b, ...others] = squad(s, 'BI1');
    s.units = s.units.filter((u) => !others.includes(u));
    s.squads.BI1.post = { x: 4.5, y: 2.5 };
    a.x = 4.5; a.y = 8.5; b.x = 5.3; b.y = 8.5;
    const m = post(s, 'marauder', 4.5, 7.6);
    m.maxHp = m.hp = 1000;
    run(s, 2);
    expect([a.id, b.id]).toContain(m.enemy!.targetUnit);
    expect(a.soldier!.targetUnit).toBe(m.id);
    expect(b.soldier!.targetUnit).toBe(m.id);
  });

  it('lets an enemy that is after nobody walk by, and goes on to its post', () => {
    const { s, a } = onTheWay();
    const r = post(s, 'ram', 5.6, 8.9);                   // beside him and out of his way; a ram minds no people
    run(s, 2);
    expect(a.soldier!.targetUnit).toBeNull();
    expect(r.hp).toBe(r.maxHp);
    expect(Math.hypot(a.x - 4.5, a.y - 8.5)).toBeGreaterThan(1);
  });

  it('does not follow the raider further than its own reach of guard: it goes on to its post when the raider is carried off', () => {
    const { s, a } = onTheWay();
    const m = post(s, 'marauder', 4.5, 7.6);
    m.maxHp = m.hp = 1000;
    run(s, 1);
    expect(a.soldier!.targetUnit).toBe(m.id);
    m.x = 1.5; m.y = 12.5;                                // three cells and more from him, and still after him
    run(s, 1 / 30);
    expect(a.soldier!.targetUnit).toBeNull();
  });
});
