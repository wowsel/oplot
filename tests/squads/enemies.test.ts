import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { CASTLE_SPOT, KING_ID, createWorld, damageUnit, issue, replay, sealLog, startLog, step, type GameEvent } from '../../src/sim';
import { WORLD, battle, build, foe, king, nightWith, order, post, put, run, shots, squad } from './helpers';

// Shieldbearers of BI2 hold the post (19.5, 6.5), a cell north of the east lane; the lane runs west along y = 7.5.

describe('raiders and the shieldbearers', () => {
  it('go for a shieldbearer within 2.5 cells before anyone else, however near the king is', () => {
    const s = nightWith(['BI2:shieldbearers']);
    put(s, 21, 8.2);
    king(s).cooldown = 100000;
    const m = foe(s, 'marauder', 'east', 5);              // at (20.5, 7.5): 0.9 from the king, 1.5 from a shieldbearer
    run(s, 1 / 30);
    expect(squad(s, 'BI2').map((u) => u.id)).toContain(m.enemy!.targetUnit);
  });

  it('turn from the king to a shieldbearer they come near', () => {
    const s = nightWith(['BI2:shieldbearers']);
    for (const u of squad(s, 'BI2')) u.cooldown = 100000;
    put(s, 23.5, 8.5);
    king(s).cooldown = 100000;
    const m = foe(s, 'marauder', 'east', 1.5);            // at (24, 7.5): 4.6 cells from the shieldbearers
    run(s, 0.3);
    expect(m.enemy!.targetUnit).toBe(KING_ID);
    put(s, 21, 8.2);
    m.x = 20.5; m.y = 7.5;
    run(s, 1 / 30);
    expect(m.enemy!.targetUnit).toBeLessThan(0);
  });

  it('do not draw a hound or a ram: a hound minds nobody who hurt it without a blade that draws, a ram minds nobody', () => {
    const s = nightWith(['BI2:shieldbearers']);
    for (const u of squad(s, 'BI2')) u.cooldown = 100000;
    put(s, 21, 8.2);
    king(s).cooldown = 100000;
    const h = foe(s, 'hound', 'east', 5);
    const r = foe(s, 'ram', 'east', 4);
    h.maxHp = h.hp = 1000;
    damageUnit(s, WORLD, h.id, 1, 'normal', { unitId: KING_ID, via: 'attack' });
    run(s, 0.2);
    expect(h.enemy!.targetUnit).toBeNull();
    expect(r.enemy!.targetUnit).toBeNull();
  });

  it('take the blows meant for others: with the king a step away, every blow of a marauder falls on a shieldbearer, 5 × 0.6 each', () => {
    const s = nightWith(['BI2:shieldbearers']);
    for (const u of squad(s, 'BI2')) u.cooldown = 100000;
    put(s, 21, 8.2);
    king(s).cooldown = 100000;
    const m = foe(s, 'marauder', 'east', 5);              // 0.9 from the king, 1.5 from a shieldbearer
    const events = run(s, 3);
    const hits = events.filter((e) => e.type === 'unitHit' && e.unitId <= 0) as Extract<GameEvent, { type: 'unitHit' }>[];
    expect(hits.length).toBeGreaterThanOrEqual(2);
    for (const hit of hits) {
      expect(hit.unitId).toBeLessThan(0);
      expect(hit).toMatchObject({ amount: 5 * 0.6, source: { unitId: m.id, via: 'attack' } });
    }
    expect(king(s).hp).toBe(king(s).maxHp);
  });

  it('do not draw a raider through a standing wall: it breaks the wall instead of turning to and fro', () => {
    const s = nightWith(['W2:wall', 'BI2:shieldbearers']);
    // The squad stands inside the yard, right behind the wall of the east pass, and does not come out.
    s.squads.BI2.post = { x: 16.5, y: 7.5 };
    for (const [i, u] of squad(s, 'BI2').entries()) { u.x = [16.85, 16.85, 16.15][i]; u.y = [7.15, 7.85, 7.15][i]; u.speed = 0; }
    const m = foe(s, 'marauder', 'east', 6.2);            // at (19.3, 7.5), at the wall: 2.5 cells from two shieldbearers
    m.maxHp = m.hp = 1000;
    const before = s.buildings.W2.hp;
    const events = run(s, 5);
    expect(m.enemy).toMatchObject({ targetUnit: null, targetSpot: 'W2' });
    const blows = events.filter((e) => e.type === 'unitAttacked' && e.unitId === m.id && e.spotId === 'W2').length;
    expect(blows).toBeGreaterThanOrEqual(4);              // once a second, never losing a blow to a change of mind
    expect(s.buildings.W2.hp).toBe(before - 5 * 0.5 * blows);
    // With the wall down the way is open, and the shieldbearers draw it.
    s.buildings.W2.hp = 0;
    run(s, 0.5);
    expect(m.enemy!.targetUnit).toBeLessThan(0);
  });
});

describe('enemies and the squads', () => {
  it('the chief\'s blow takes everyone within 1.5 cells of the soldier he strikes', () => {
    const s = nightWith(['BI2:shieldbearers']);
    const c = foe(s, 'chief', 'east', 5);
    const events = run(s, 4);
    const blow = events.find((e) => e.type === 'unitStruck' && e.unitId === c.id) as Extract<GameEvent, { type: 'unitStruck' }>;
    expect(blow.targetIds).toHaveLength(3);
    const blows = events.filter((e) => e.type === 'unitStruck' && e.unitId === c.id).length;
    expect(squad(s, 'BI2').map((u) => u.hp)).toEqual(Array(3).fill(160 - 40 * 0.6 * blows));
  });

  it('a fallen soldier is off the field, and the enemy that felled the last one turns on their barracks', () => {
    const s = nightWith(['BI2:shieldbearers']);
    for (const u of squad(s, 'BI2')) { u.hp = 1; u.cooldown = 100000; }
    const m = foe(s, 'armored', 'east', 5);
    const events = run(s, 14);
    expect(events.filter((e) => e.type === 'unitDied' && e.kind === 'shieldbearer')).toHaveLength(3);
    expect(squad(s, 'BI2')).toEqual([]);
    expect(m.enemy).toMatchObject({ targetUnit: null, targetSpot: 'BI2' });
    expect(s.buildings.BI2.hp).toBeLessThan(250);
  });
});

describe('whole nights with squads', () => {
  const everything = [
    'W1:wall', 'W2:wall', 'W3:wall', 'T1:arrowtower', 'T2:catapult', 'T3:arrowtower', 'T4:catapult',
    'BI1:spearmen', 'BI2:shieldbearers', 'BA1:bowmen', 'BA2:crossbowmen', 'R1:goldmine', 'M1:windmill',
  ];

  for (let day = 1; day <= 10; day += 1) {
    it(`night ${day} ends by itself with four squads and four towers fighting, and nobody gets stuck`, () => {
      const s = battle();
      order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
      build(s, everything, 1);
      s.day = day;
      order(s, { type: 'startNight' });
      const events = run(s, 300);
      expect(s.phase).not.toBe('night');
      // The remedy for the stuck is for the rare one shoved off its way by a crowd, not for a night's every enemy.
      expect(events.filter((e) => e.type === 'unitUnstuck').length).toBeLessThanOrEqual(1);
      expect(events.some((e) => e.type === 'unitShot')).toBe(true);
      if (s.phase === 'day') {
        // In the morning every squad is whole again.
        expect(s.units.filter((u) => u.soldier).length).toBe(4 + 3 + 4 + 3);
        expect(s.units.every((u) => u.hp === u.maxHp)).toBe(true);
      }
    });
  }

  it('plays back from the journal blow for blow: a whole night with four squads', () => {
    const s = battle();
    s.day = 4;
    const log = startLog(s);
    for (const entry of ['W1:wall', 'T3:arrowtower', 'BI1:spearmen', 'BI2:shieldbearers', 'BA1:bowmen', 'BA2:crossbowmen']) {
      const [spotId, variantId] = entry.split(':');
      issue(s, WORLD, log, { type: 'build', spotId, variantId });
    }
    issue(s, WORLD, log, { type: 'startNight' });
    let shot = false, struck = false;
    for (let i = 0; i < 9000 && s.phase === 'night'; i += 1) {
      step(s, WORLD);
      for (const e of s.events) {
        if (e.type === 'unitShot') shot = true;
        if (e.type === 'unitStruck' && e.unitId < 0) struck = true;
      }
      s.events = [];
    }
    sealLog(s, log);
    expect(s.phase).not.toBe('night');
    expect([shot, struck]).toEqual([true, true]);
    expect(replay(CONTENT, JSON.parse(JSON.stringify(log))).state).toEqual({ ...s, events: expect.anything() });
  });

  it('keep a step well under four milliseconds with 150 enemies, 22 soldiers, four towers and a Citadel', () => {
    // Nobody falls while the time is taken: the field stays full.
    const tough = Object.fromEntries(Object.entries(CONTENT.units).map(([id, def]) => [id, { ...def, hp: 1e9 }]));
    const world = createWorld({ ...CONTENT, units: tough }, 'greenford');
    const s = battle(world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' }, world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
    build(s, everything, 3, world);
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
    expect(s.units).toHaveLength(1 + 22 + 150);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(60);
  });

  it('a squad of spearmen by the west lane and the king at the east pass win the first night without a scratch on the castle', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    put(s, 16.5, 7.5);
    order(s, { type: 'startNight' });
    const events = run(s, 120);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    expect(events.filter((e) => e.type === 'unitDied' && e.kind === 'marauder' && (e.source.unitId ?? 0) < 0).length).toBeGreaterThanOrEqual(3);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(800);
    expect(shots(events)).toEqual([]);
  });
});
