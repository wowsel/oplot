import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/sim';
import { at, hitsOn, nightWith, post, run, squad } from './helpers';

// Spearmen of BI1 hold the post (4.5, 8.5), a cell south of the west lane.

const struck = (events: GameEvent[], unitId: number) =>
  events.filter((e) => e.type === 'unitStruck' && e.unitId === unitId) as Extract<GameEvent, { type: 'unitStruck' }>[];

describe('soldiers with blades', () => {
  it('go for an enemy that comes within 3 cells and strike it: a spearman takes 8 off a marauder once a second', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    for (const other of squad(s, 'BI1').slice(1)) other.cooldown = 100000;
    const m = post(s, 'ram', 4.15, 6.0);                  // 2.15 cells north of the first spearman
    const events = run(s, 3);
    expect(a.soldier!.targetUnit).toBe(m.id);
    expect(a.attacking).toBe(true);
    const reach = Math.hypot(a.x - m.x, a.y - m.y) - 0.45; // from the spearman to the ram's edge
    expect(reach).toBeLessThanOrEqual(1.3);
    expect(reach).toBeGreaterThan(0.5);                   // it stopped at its spear's length, not at the ram's side
    const blows = struck(events, a.id);
    expect(blows.length).toBeGreaterThanOrEqual(2);
    expect(blows[0]).toEqual({ type: 'unitStruck', unitId: a.id, targetIds: [m.id] });
    expect(hitsOn(events, m.id)[0]).toEqual({ type: 'unitHit', unitId: m.id, amount: 8 * 0.6, source: { unitId: a.id, via: 'attack' } });
  });

  it('are credited with those they kill, and go back to their places when nobody is left', () => {
    const s = nightWith(['BI1:spearmen']);
    const m = post(s, 'marauder', 4.5, 6.6);
    const events = run(s, 4);
    const died = events.find((e) => e.type === 'unitDied')!;
    expect(died).toMatchObject({ unitId: m.id });
    expect((died as Extract<GameEvent, { type: 'unitDied' }>).source.unitId).toBeLessThan(0);
    run(s, 3);
    expect(squad(s, 'BI1').map(at)).toEqual([[4.15, 8.15], [4.85, 8.15], [4.15, 8.85], [4.85, 8.85]]);
    expect(squad(s, 'BI1').every((u) => !u.attacking && u.soldier!.targetUnit === null)).toBe(true);
  });

  it('do half as much again to the fast: a spearman takes 12 off a hound', () => {
    const s = nightWith(['BI1:spearmen']);
    const h = post(s, 'hound', 4.5, 7.6);
    h.maxHp = h.hp = 1000;
    const events = run(s, 2);
    expect(hitsOn(events, h.id).length).toBeGreaterThan(0);
    for (const hit of hitsOn(events, h.id)) expect(hit.amount).toBe(12);
  });

  it('take no notice of an enemy further than 3 cells from them', () => {
    const s = nightWith(['BI1:spearmen']);
    post(s, 'ram', 4.5, 4.4);                             // 3.75 cells from the nearest spearman
    run(s, 2);
    expect(squad(s, 'BI1').map(at)).toEqual([[4.15, 8.15], [4.85, 8.15], [4.15, 8.85], [4.85, 8.85]]);
  });

  it('do not go for an enemy further than 4 cells from their post, however near it is to them', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    for (const other of squad(s, 'BI1').slice(1)) other.hp = 0;
    a.x = 7.0; a.y = 8.5;                                 // on its way back from somewhere
    const far = post(s, 'ram', 8.7, 8.5);                 // 4.2 cells from the post, 1.7 from the spearman
    far.cooldown = 100000;
    run(s, 0.5);
    expect(a.soldier!.targetUnit).toBeNull();
    expect(a.x).toBeLessThan(6.5);                        // it walks home
    const near = post(s, 'ram', 8.3, 8.5);                // 3.8 cells from the post
    near.cooldown = 100000;
    a.x = 7.0;
    run(s, 0.5);
    expect(a.soldier!.targetUnit).toBe(near.id);
    expect(a.x).toBeGreaterThan(6.4);
  });

  it('let go of an enemy that has got further than 4 cells from their post', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    const m = post(s, 'ram', 4.5, 6.6);
    m.cooldown = 100000;
    run(s, 1);
    expect(a.soldier!.targetUnit).toBe(m.id);
    m.x = 9.5; m.y = 8.5;                                 // 5 cells from the post
    run(s, 2);
    expect(squad(s, 'BI1').every((u) => u.soldier!.targetUnit === null)).toBe(true);
    expect(at(a)).toEqual([4.15, 8.15]);
  });

  it('keep to an enemy that is further than 3 cells from them while it is within 4 of their post', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    const m = post(s, 'ram', 4.5, 6.6);
    m.cooldown = 100000;
    run(s, 1);
    expect(a.soldier!.targetUnit).toBe(m.id);
    m.x = 8.3; m.y = 8.5;                                 // 3.8 cells from the post
    expect(Math.hypot(a.x - m.x, a.y - m.y)).toBeGreaterThan(3);
    run(s, 1 / 30);
    expect(a.soldier!.targetUnit).toBe(m.id);
    run(s, 3);
    expect(a.attacking).toBe(true);                       // it has walked up to the ram
  });

  it('do not go for an enemy behind a rock: 2 cells away, and more than 8 to walk', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    for (const other of squad(s, 'BI1').slice(1)) other.hp = 0;
    s.squads.BI1.post = { x: 6.5, y: 13.5 };
    a.x = 6.15; a.y = 13.15;                              // at its place by the new post
    const m = post(s, 'ram', 8.5, 13.5);                  // across the rocks of the west pass
    m.cooldown = 100000;
    run(s, 1);
    expect(a.soldier!.targetUnit).toBeNull();
    expect(at(a)).toEqual([6.15, 13.15]);
    m.x = 5.5; m.y = 11.5;                                // as far, on the soldier's side of the rocks
    run(s, 1 / 30);
    expect(a.soldier!.targetUnit).toBe(m.id);
  });

  it('are stronger at a higher level: 10 a blow at level 2', () => {
    const s = nightWith(['BI1:spearmen'], 2);
    const m = post(s, 'marauder', 4.5, 7.2);
    m.maxHp = m.hp = 1000;
    const events = run(s, 1);
    expect(hitsOn(events, m.id)[0].amount).toBe(10);
  });
});
