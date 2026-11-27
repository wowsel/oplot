import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { createWorld, type Content, type GameEvent } from '../../src/sim';
import { at, foe, hitsOn, landings, nightWith, post, run, squad } from './helpers';

// Shooters of BA2 hold the post (4.5, 4.5), behind their barracks and three cells north of the west lane.

const loosed = (events: GameEvent[]) => events.filter((e) => e.type === 'unitShot') as Extract<GameEvent, { type: 'unitShot' }>[];

describe('soldiers who shoot', () => {
  it('shoot from where they stand at an enemy within their range: a bowman\'s arrow takes 6 off a marauder', () => {
    const s = nightWith(['BA2:bowmen']);
    const m = post(s, 'marauder', 4.5, 8.5);
    m.maxHp = m.hp = 1000;
    const first = run(s, 1 / 30);
    const ids = squad(s, 'BA2').map((u) => u.id);
    expect(loosed(first).map((e) => [e.unitId, e.targetId])).toEqual(ids.map((id) => [id, m.id]));
    expect(s.projectiles[0]).toMatchObject({ source: { unitId: ids[0], via: 'attack' }, damage: 6, damageType: 'normal', splash: 0 });
    expect(s.projectiles[0].speed).toBeCloseTo(12 / 30);
    const events = run(s, 1);
    const hits = hitsOn(events, m.id);
    expect(hits[0]).toMatchObject({ type: 'unitHit', unitId: m.id, amount: 6 });
    expect(hits.slice(0, 4).map((h) => h.source.unitId).sort()).toEqual([...ids].sort());
    expect(squad(s, 'BA2').map(at)).toEqual([[4.15, 4.15], [4.85, 4.15], [4.15, 4.85], [4.85, 4.85]]);
    expect(squad(s, 'BA2').every((u) => u.attacking)).toBe(true);
  });

  it('shoot once in 0.9 seconds each: forty arrows from a squad of four in nine seconds', () => {
    const s = nightWith(['BA2:bowmen']);
    const m = post(s, 'ram', 4.5, 8.5);
    m.maxHp = m.hp = 1e6;
    expect(loosed(run(s, 9))).toHaveLength(40);
  });

  it('do not leave their places for an enemy out of range: 5 cells to its edge', () => {
    const s = nightWith(['BA2:bowmen']);
    post(s, 'ram', 4.5, 10.45);                            // edge 5.16 cells from the nearest bowman
    const events = run(s, 2);
    expect(loosed(events)).toEqual([]);
    expect(squad(s, 'BA2').map(at)).toEqual([[4.15, 4.15], [4.85, 4.15], [4.15, 4.85], [4.85, 4.85]]);
    post(s, 'ram', 4.5, 10.2);                             // edge 4.91 cells from the nearest
    expect(loosed(run(s, 1 / 30)).length).toBeGreaterThan(0);
  });

  it('shoot on their way back to their places', () => {
    const s = nightWith(['BA2:bowmen']);
    const [a] = squad(s, 'BA2');
    for (const other of squad(s, 'BA2').slice(1)) other.hp = 0;
    a.x = 1.5; a.y = 4.5;                                 // 2.65 cells from its place
    const m = post(s, 'ram', 4.5, 8.5);
    m.maxHp = m.hp = 1e6;
    const events = run(s, 1);
    expect(loosed(events).length).toBe(2);                // steps 1 and 28
    expect(a.x).toBeGreaterThan(3);                       // walking all the while
    run(s, 1);
    expect(at(a)).toEqual([4.15, 4.15]);
    expect(a.attacking).toBe(true);
  });

  it('pierce armour when they are crossbowmen: 14 becomes 18.2 on a latnik, once in 2.2 seconds', () => {
    const s = nightWith(['BA2:crossbowmen']);
    const m = post(s, 'armored', 4.5, 7.5);
    m.maxHp = m.hp = 1e6;
    const events = run(s, 4.5);
    expect(squad(s, 'BA2')).toHaveLength(3);
    expect(loosed(events)).toHaveLength(9);               // three volleys: steps 1, 67, 133
    expect(hitsOn(events, m.id)[0].amount).toBeCloseTo(14 * 1.3);
  });

  it('keep to the enemy they shoot at while it is within range, and take the nearest when it is gone', () => {
    const s = nightWith(['BA2:bowmen']);
    const first = post(s, 'ram', 4.5, 7.0);
    run(s, 1 / 30);
    const nearer = post(s, 'ram', 4.5, 5.8);
    run(s, 1);
    expect(squad(s, 'BA2').every((u) => u.soldier!.targetUnit === first.id)).toBe(true);
    first.hp = 0;
    run(s, 1);
    expect(squad(s, 'BA2').every((u) => u.soldier!.targetUnit === nearer.id)).toBe(true);
  });

  it('do not bring a hound on themselves by hitting it: an arrow does not draw', () => {
    const s = nightWith(['BA2:bowmen']);
    const h = foe(s, 'hound', 'west', 3);
    h.maxHp = h.hp = 1000;
    const events = run(s, 1);
    expect(landings(events).length).toBeGreaterThan(0);
    expect(h.hp).toBeLessThan(1000);
    expect(h.enemy).toMatchObject({ targetUnit: null, provokedBy: null });
  });

  it('wait when the air is full of shots', () => {
    const content: Content = { ...CONTENT, combat: { ...CONTENT.combat, maxProjectiles: 2 } };
    const world = createWorld(content, 'greenford');
    const s = nightWith(['BA2:bowmen'], 1, world);
    const m = post(s, 'ram', 4.5, 2.0, world);
    m.maxHp = m.hp = 1e6;
    const who: number[] = [];
    for (let i = 0; i < 20; i += 1) {
      who.push(...loosed(run(s, 1 / 30, world)).map((e) => e.unitId));
      expect(s.projectiles.length).toBeLessThanOrEqual(2);
    }
    const ids = squad(s, 'BA2').map((u) => u.id);
    expect(who.slice(0, 4)).toEqual(ids);                 // two at once, the other two as soon as there is room
  });
});
