import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { CASTLE_SPOT, KING_ID, createWorld, type Content } from '../../src/sim';
import { WORLD, battle, build, foe, hitsOn, king, landings, nightWith, order, post, put, run, shots } from './helpers';

// The catapult on T3 takes the cell (3, 9): its middle is at (3.5, 9.5). The castle takes the cells (12..13, 7..8).

describe('a catapult', () => {
  it('does not shoot at an enemy nearer than 2 cells, however near the others are to that one', () => {
    const s = nightWith(['T3:catapult']);
    post(s, 'marauder', 3.5, 7.7);                        // 1.8 cells away
    expect(shots(run(s, 4))).toEqual([]);
    const far = post(s, 'marauder', 3.5, 7.4);            // 2.1 cells away
    expect(shots(run(s, 1 / 30))).toMatchObject([{ spotId: 'T3', targetId: far.id }]);
  });

  it('reaches 6.5 cells and shoots once in 3 seconds', () => {
    const s = nightWith(['T3:catapult']);
    post(s, 'ram', 4 + 6.9, 9.5);                         // edge 6.45 cells from the east wall
    const at: number[] = [];
    for (let i = 1; i <= 100; i += 1) if (shots(run(s, 1 / 30)).length > 0) at.push(i);
    expect(at).toEqual([1, 91]);
  });

  it('hits everyone whose middle is within 1.2 cells of where the stone lands, for 30 each, and nobody further', () => {
    const s = nightWith(['T3:catapult']);
    const aimed = post(s, 'armored', 3.5, 5.5);
    const beside = post(s, 'armored', 2.5, 5.2);          // 1.04 from the first, and further from the castle: the first is aimed at
    const edge = post(s, 'ram', 3.5, 4.35);               // 1.15 away
    const out = post(s, 'ram', 2.6, 4.6);                 // 1.27 away: its edge is within 1.2, its middle is not
    const events = run(s, 1);
    const [landed] = landings(events);
    expect(landed).toMatchObject({ x: 3.5, y: 5.5, hitIds: [aimed.id, beside.id, edge.id] });
    for (const u of [aimed, beside, edge]) expect(hitsOn(events, u.id)).toMatchObject([{ amount: 30 * 0.6, source: { spotId: 'T3', via: 'attack' } }]);
    expect(hitsOn(events, out.id)).toEqual([]);
  });

  it('never hurts the player\'s own: the king stands in the middle of it unharmed', () => {
    const s = nightWith(['T3:catapult']);
    const m = post(s, 'ram', 3.5, 5.5);
    put(s, 3.5, 5.0);
    king(s).cooldown = 100000;
    const events = run(s, 1);
    expect(landings(events)).toMatchObject([{ hitIds: [m.id] }]);
    expect(hitsOn(events, KING_ID).filter((e) => e.source.spotId !== undefined)).toEqual([]);
  });

  it('still hits those around when the one it aimed at has fallen: the stone lands where that one was', () => {
    const s = nightWith(['T3:catapult']);
    const aimed = post(s, 'marauder', 3.5, 5.5);
    const beside = post(s, 'armored', 2.6, 5.3);
    run(s, 1 / 30);
    aimed.hp = 0;
    const events = run(s, 1);
    expect(landings(events)).toMatchObject([{ x: 3.5, y: 5.5, hitIds: [beside.id] }]);
    expect(beside.hp).toBe(110 - 18);
  });

  it('kills a pack of marauders with one stone', () => {
    const s = nightWith(['T3:catapult']);
    for (const dx of [-0.6, 0, 0.6]) post(s, 'marauder', 3.5 + dx, 6.5);
    const events = run(s, 1);
    expect(events.filter((e) => e.type === 'unitDied')).toHaveLength(3);
  });
});

describe('a tower of a higher level', () => {
  it('hits harder: 18 an arrow at level 2', () => {
    const s = nightWith(['T3:arrowtower'], 2);
    const r = post(s, 'ram', 3.5, 7.5);
    const events = run(s, 0.5);
    expect(hitsOn(events, r.id)).toMatchObject([{ amount: 18 * 0.6 }]);
  });
});

describe('the Citadel', () => {
  function citadel(level: 2 | 3) {
    const s = battle();
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    if (level === 3) order(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    return s;
  }

  it('does not shoot while the castle is of the first level, nor as the Royal Court', () => {
    const s = nightWith([]);
    post(s, 'ram', 9.5, 7.5);
    expect(shots(run(s, 2))).toEqual([]);
    const court = nightWith([], 3);
    post(court, 'ram', 9.5, 7.5);
    expect(shots(run(court, 2))).toEqual([]);
  });

  it('shoots from the castle at one enemy within 6.5 cells at level 2: 12 a shot, every 0.6 seconds', () => {
    const s = citadel(2);
    order(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    s.events = [];
    put(s, 13.5, 13.5);
    const near = post(s, 'ram', 9.5, 7.5);
    post(s, 'ram', 8.5, 7.5);
    post(s, 'ram', 12 - 7.05, 7.5);                       // edge 6.6 cells from the castle's west wall
    const events = run(s, 1.3);
    expect(shots(events).map((e) => [e.spotId, e.targetId])).toEqual([[CASTLE_SPOT, near.id], [CASTLE_SPOT, near.id], [CASTLE_SPOT, near.id]]);
    expect(s.projectiles.length + landings(events).length).toBe(3);
    expect(hitsOn(events, near.id)[0]).toMatchObject({ amount: 12 * 0.6, source: { spotId: CASTLE_SPOT, via: 'attack' } });
  });

  it('reaches those who stand at its own walls in the passes: the range is taken from the castle\'s walls', () => {
    const s = citadel(2);
    order(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    order(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    s.events = [];
    put(s, 13.5, 13.5);
    const m = foe(s, 'armored', 'west', 4);
    const events = run(s, 6);
    expect(m.enemy).toMatchObject({ targetSpot: 'W1' });
    expect(m.x).toBeLessThan(6.5);                        // it stands a cell before the wall, which begins at x = 7
    expect(shots(events, CASTLE_SPOT).length).toBeGreaterThan(0);
  });

  it('shoots at two enemies at once at level 3, 18 a shot; at one when there is only one', () => {
    const s = citadel(3);
    order(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    s.events = [];
    put(s, 13.5, 13.5);
    const a = post(s, 'ram', 9.5, 7.5);
    const b = post(s, 'ram', 17.5, 7.5);
    post(s, 'ram', 7.5, 7.5);                             // the third nearest is left alone
    const first = run(s, 1 / 30);
    expect(shots(first).map((e) => e.targetId)).toEqual([a.id, b.id]);
    expect(s.projectiles.map((p) => p.damage)).toEqual([18, 18]);
    a.hp = 0;
    b.hp = 0;
    const later = run(s, 0.6);
    expect(shots(later)).toHaveLength(1);
  });
});

describe('the shots in the air', () => {
  it('are never more than the limit: a building that would add one waits and shoots as soon as there is room', () => {
    const content: Content = { ...CONTENT, combat: { ...CONTENT.combat, maxProjectiles: 1 } };
    const world = createWorld(content, 'greenford');
    const s = nightWith(['T3:arrowtower', 'T4:arrowtower'], 1, world);
    post(s, 'ram', 3.5, 5.0, world);                      // 4.5 cells from T3: twelve steps of flight
    post(s, 'ram', 22.5, 5.0, world);
    const spots: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      spots.push(...shots(run(s, 1 / 30, world)).map((e) => e.spotId));
      expect(s.projectiles.length).toBeLessThanOrEqual(1);
    }
    expect(spots).toEqual(['T3', 'T4', 'T3']);
  });

  it('are never more than the limit within one volley either: a Citadel with room for one shot makes one and reloads', () => {
    const content: Content = { ...CONTENT, combat: { ...CONTENT.combat, maxProjectiles: 1 } };
    const world = createWorld(content, 'greenford');
    const s = battle(world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' }, world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
    order(s, { type: 'startNight' }, world);
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    s.events = [];
    put(s, 13.5, 13.5);
    const a = post(s, 'ram', 9.5, 7.5, world);
    post(s, 'ram', 17.5, 7.5, world);
    expect(shots(run(s, 1 / 30, world)).map((e) => e.targetId)).toEqual([a.id]);
    expect(s.reload[CASTLE_SPOT]).toBe(18);
  });

  it('keep a step well under four milliseconds with 150 enemies, four towers and a Citadel shooting', () => {
    // Nobody falls while the time is taken: the field stays full.
    const tough = Object.fromEntries(Object.entries(CONTENT.units).map(([id, def]) => [id, { ...def, hp: 1e9 }]));
    const world = createWorld({ ...CONTENT, units: tough }, 'greenford');
    const s = battle(world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' }, world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
    build(s, ['T1:arrowtower', 'T2:catapult', 'T3:arrowtower', 'T4:catapult', 'W1:wall', 'W2:wall', 'W3:wall'], 3, world);
    s.day = 9;
    order(s, { type: 'startNight' }, world);
    put(s, 13.5, 13.5);
    const gates = ['west', 'east', 'north'];
    s.spawns = Array.from({ length: 150 }, (_, i) => ({ atTick: 1 + i, gateId: gates[i % 3], enemy: i % 5 === 0 ? 'armored' : 'marauder' }));
    for (const b of Object.values(s.buildings)) b.hp = 1e9;
    run(s, 5, world);
    const started = performance.now();
    let most = 0;
    for (let i = 0; i < 300; i += 1) {
      run(s, 1 / 30, world);
      most = Math.max(most, s.projectiles.length);
    }
    expect((performance.now() - started) / 300).toBeLessThan(4);
    expect(s.units).toHaveLength(151);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(60);
  });
});

describe('whole nights with towers', () => {
  for (let day = 1; day <= 10; day += 1) {
    it(`night ${day} ends by itself with every tower shooting, and nobody gets stuck`, () => {
      const s = battle();
      order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
      order(s, { type: 'upgrade', spotId: CASTLE_SPOT });
      build(s, ['T1:arrowtower', 'T2:catapult', 'T3:arrowtower', 'T4:catapult', 'W1:wall', 'W2:wall', 'W3:wall', 'R1:goldmine', 'M1:windmill'], 3);
      s.day = day;
      order(s, { type: 'startNight' });
      const events = run(s, 300);
      expect(s.phase).not.toBe('night');
      expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
      expect(shots(events).length).toBeGreaterThan(0);
      expect(s.projectiles).toEqual([]);
    });
  }

  it('one arrow tower by the west lane takes its share of the first night', () => {
    const s = battle();
    build(s, ['T3:arrowtower']);
    put(s, 9.5, 7.5);
    order(s, { type: 'startNight' });
    const events = run(s, 120);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    const byTower = events.filter((e) => e.type === 'unitDied' && e.source.spotId === 'T3').length;
    expect(byTower).toBeGreaterThanOrEqual(1);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(800);
  });
});
