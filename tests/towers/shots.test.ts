import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { issue, replay, sealLog, startLog, step, type GameEvent } from '../../src/sim';
import { WORLD, battle, build, foe, hitsOn, king, landings, nightWith, order, post, put, run, shots } from './helpers';

// The tower on T3 takes the cell (3, 9): its middle is at (3.5, 9.5), two cells south of the west lane.

describe('an arrow tower', () => {
  it('shoots at an enemy within 5.5 cells: the arrow flies 12 cells a second and takes 12 off a marauder', () => {
    const s = nightWith(['T3:arrowtower']);
    const m = post(s, 'marauder', 3.5, 7.3);              // 2.2 cells away
    const first = run(s, 1 / 30);
    expect(shots(first)).toEqual([{ type: 'buildingShot', spotId: 'T3', projectileId: 1, targetId: m.id }]);
    expect(s.projectiles).toMatchObject([{
      id: 1, source: { spotId: 'T3', via: 'attack' }, x: 3.5, targetId: m.id, toX: 3.5, toY: 7.3, damage: 12, damageType: 'normal', splash: 0,
    }]);
    expect(s.projectiles[0].speed).toBeCloseTo(0.4);      // cells a step
    expect(s.projectiles[0].y).toBeCloseTo(9.1);          // the first stretch is flown on the step of the shot
    const flight = run(s, 4 / 30);
    expect(flight).toEqual([]);                           // five steps in the air
    expect(s.projectiles[0].y).toBeCloseTo(7.5);
    const landing = run(s, 1 / 30);
    expect(landing).toEqual([
      { type: 'projectileLanded', projectileId: 1, x: 3.5, y: 7.3, hitIds: [m.id] },
      { type: 'unitHit', unitId: m.id, amount: 12, source: { spotId: 'T3', via: 'attack' } },
    ]);
    expect(m.hp).toBe(18);
    expect(s.projectiles).toEqual([]);
  });

  it('measures its range from its own walls to the enemy\'s edge', () => {
    const s = nightWith(['T3:arrowtower']);
    post(s, 'marauder', 4 + 5.85, 9.5);                   // edge 5.55 cells from the east wall
    expect(shots(run(s, 1))).toEqual([]);
    const near = post(s, 'marauder', 3.5, 9 - 5.75);      // edge 5.45 cells from the north wall
    expect(shots(run(s, 1 / 30))).toMatchObject([{ targetId: near.id }]);
  });

  it('shoots every 0.7 seconds', () => {
    const s = nightWith(['T3:arrowtower']);
    post(s, 'ram', 3.5, 7.5);
    const at: number[] = [];
    for (let i = 1; i <= 64; i += 1) if (shots(run(s, 1 / 30)).length > 0) at.push(i);
    expect(at).toEqual([1, 22, 43, 64]);
  });

  it('picks the enemy nearest to the castle of those within its range, not the nearest to itself; of two equally near to the castle the one that came first', () => {
    // The owner, 2026-10-09: «враги бьют замок а лучники стреляют вообще хз по кому». The castle is to the east, at (12..13, 7..8).
    const s = nightWith(['T3:arrowtower']);
    const beside = post(s, 'marauder', 2.5, 8.5);         // right at the tower, the furthest from the castle
    const ahead = post(s, 'marauder', 6.5, 7.5);          // three cells from the tower, 5.5 from the castle
    const twin = post(s, 'marauder', 6.5, 8.3);           // as far from the castle, came later
    expect(shots(run(s, 1 / 30))).toMatchObject([{ targetId: ahead.id }]);
    ahead.hp = 0;
    expect(shots(run(s, 0.7))).toMatchObject([{ targetId: twin.id }]);
    twin.hp = 0;
    expect(shots(run(s, 0.7))).toMatchObject([{ targetId: beside.id }]);
  });

  it('never misses an enemy that moves: the arrow follows it', () => {
    const s = nightWith(['T3:arrowtower']);
    const h = post(s, 'hound', 1.5, 7.5);
    run(s, 1 / 30);
    const events: GameEvent[] = [];
    for (let i = 0; i < 30 && s.projectiles.some((p) => p.id === 1); i += 1) {
      h.x += 2.9 / 30;                                    // it runs across the tower's field at its own pace
      events.push(...run(s, 1 / 30));
    }
    const [landed] = landings(events);
    expect(landed).toMatchObject({ projectileId: 1, hitIds: [h.id] });
    expect(landed.x).toBeCloseTo(h.x);
    expect(h.hp).toBe(18 - 12);
  });

  it('wastes the arrow when its target falls first: it comes down where the target was and hurts nobody', () => {
    const s = nightWith(['T3:arrowtower']);
    const m = post(s, 'marauder', 3.5, 6.5);
    run(s, 1 / 30);
    m.hp = 0;                                             // somebody else got it
    const other = post(s, 'marauder', 3.5, 6.5);          // and another stands on the very same spot
    const events = run(s, 0.4);
    expect(landings(events)[0]).toEqual({ type: 'projectileLanded', projectileId: 1, x: 3.5, y: 6.5, hitIds: [] });
    expect(hitsOn(events, other.id)).toEqual([]);
  });

  it('is credited with those it kills', () => {
    const s = nightWith(['T3:arrowtower']);
    const h = post(s, 'hound', 3.5, 7.5);
    const events = run(s, 1.2);                           // 18 health: two arrows
    expect(events.find((e) => e.type === 'unitDied')).toMatchObject({ unitId: h.id, source: { spotId: 'T3', via: 'attack' } });
  });

  it('does not provoke a hound: hounds mind only those who hurt them in person', () => {
    const s = nightWith(['T3:arrowtower']);
    const h = post(s, 'hound', 3.5, 7.5);
    run(s, 0.5);
    expect(h.hp).toBe(6);
    expect(h.enemy).toMatchObject({ provokedBy: null, targetUnit: null });
  });

  it('is silent once it is knocked down, and its arrows in the air still land', () => {
    const s = nightWith(['T3:arrowtower']);
    const m = post(s, 'ram', 3.5, 5.5);
    run(s, 1 / 30);
    s.buildings.T3.hp = 0;
    const events = run(s, 3);
    expect(shots(events)).toEqual([]);
    expect(landings(events)).toHaveLength(1);
    expect(hitsOn(events, m.id)).toHaveLength(1);
  });

  it('does not shoot by day', () => {
    const s = battle();
    build(s, ['T3:arrowtower']);
    post(s, 'ram', 3.5, 7.5);                             // an enemy that could only be there by mistake
    s.events = [];
    expect(run(s, 2)).toEqual([]);
    expect(s).toMatchObject({ projectiles: [], reload: {} });
  });

  it('leaves nothing in the air when the night ends: the arrow on its way is gone with the last enemy', () => {
    const s = nightWith(['T3:arrowtower']);
    s.spawns = [];
    const m = post(s, 'marauder', 3.5, 5.5);
    run(s, 2 / 30);
    expect(s.projectiles).toHaveLength(1);
    expect(s.reload.T3).toBeGreaterThan(0);
    m.hp = 0;                                             // the last enemy falls to somebody else
    const events = run(s, 1 / 30);
    expect(events.some((e) => e.type === 'nightEnded')).toBe(true);
    expect(events.some((e) => e.type === 'projectileLanded')).toBe(false);
    expect(s).toMatchObject({ phase: 'day', day: 2, projectiles: [], nextProjectileId: 1, reload: {} });
  });

  it('follows an enemy the king has thrown back', () => {
    const s = nightWith(['T3:arrowtower']);
    const r = post(s, 'ram', 3.5, 4.5);
    put(s, 1.5, 4.5);
    king(s).cooldown = 100000;
    run(s, 1 / 30);                                       // the arrow is on its way
    order(s, { type: 'move', x: 1, y: 0 });
    order(s, { type: 'ability' });
    const events = run(s, 1);
    expect(r.x).toBeGreaterThan(4.5);                     // thrown east
    const first = landings(events).find((e) => e.projectileId === 1)!;
    expect(first.hitIds).toEqual([r.id]);
    expect(Math.abs(first.x - 3.5)).toBeGreaterThan(0.5); // it came down where the ram had got to
  });

  it('plays back from a journal begun in the middle of a night, with arrows in the air', () => {
    const s = nightWith(['T3:arrowtower', 'T4:catapult']);
    s.spawns = [{ atTick: s.tick + 400, gateId: 'west', enemy: 'marauder' }];
    foe(s, 'armored', 'west', 2);
    foe(s, 'armored', 'east', 2);
    for (let i = 0; i < 24; i += 1) step(s, WORLD);
    expect(s.projectiles.length).toBeGreaterThan(0);
    s.events = [];
    const log = startLog(s);
    issue(s, WORLD, log, { type: 'move', x: 0, y: -1 });
    for (let i = 0; i < 200; i += 1) step(s, WORLD);
    sealLog(s, log);
    expect(s.phase).toBe('night');
    expect(replay(CONTENT, JSON.parse(JSON.stringify(log))).state).toEqual(s);
  });

  it('plays back from the journal shot for shot', () => {
    const s = battle();
    const log = startLog(s);
    issue(s, WORLD, log, { type: 'build', spotId: 'T3', variantId: 'arrowtower' });
    issue(s, WORLD, log, { type: 'build', spotId: 'T4', variantId: 'catapult' });
    issue(s, WORLD, log, { type: 'startNight' });
    for (let i = 0; i < 240; i += 1) step(s, WORLD);
    sealLog(s, log);
    expect(s.phase).toBe('night');
    expect(s.nextProjectileId).toBeGreaterThan(5);
    expect(replay(CONTENT, JSON.parse(JSON.stringify(log))).state).toEqual(s);
  });
});
