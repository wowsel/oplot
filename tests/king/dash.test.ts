import { describe, expect, it } from 'vitest';
import { KING_ID, createGame, createWorld, damageUnit, type GameEvent, type ModDef } from '../../src/sim';
import { WORLD, battle, emptyNight, foe, king, order, put, refused, run, withMods } from './helpers';

const hits = (events: GameEvent[], unitId: number) => events.filter((e) => e.type === 'unitHit' && e.unitId === unitId);

function night() {
  const s = battle();
  emptyNight(s);
  put(s, 13.5, 11.5);                                     // open ground south of the castle
  return s;
}

describe('the rush', () => {
  it('carries the king 4 cells the way he moves, in a quarter of a second', () => {
    const s = night();
    order(s, { type: 'move', x: 1, y: 0 });
    order(s, { type: 'ability' });
    expect(s.events).toEqual([{ type: 'abilityUsed', unitId: KING_ID, ability: 'dash', dirX: 1, dirY: 0 }]);
    expect(s.king.dash).toMatchObject({ ticksLeft: 8, dx: 0.5, dy: 0, hit: [] });
    run(s, 8 / 30);
    expect(king(s).x).toBeCloseTo(17.5);
    expect(king(s).y).toBe(11.5);
    expect(s.king.dash).toBeNull();
    run(s, 1 / 30);
    expect(king(s).x).toBeCloseTo(17.5 + 3.4 / 30);       // and walks on
  });

  it('goes the way the king faces when he stands still', () => {
    const s = night();
    put(s, 16.5, 12.5);
    order(s, { type: 'move', x: 0, y: -1 });
    run(s, 0.1);
    order(s, { type: 'move', x: 0, y: 0 });
    const from = king(s).y;
    order(s, { type: 'ability' });
    run(s, 0.5);
    expect(king(s).x).toBe(16.5);
    expect(king(s).y).toBeCloseTo(from - 4);
  });

  it('stops at what the king cannot walk through', () => {
    const s = night();
    put(s, 9.5, 11.5);
    order(s, { type: 'move', x: -1, y: 0 });              // the ridge in column 7 is 1.5 cells away
    order(s, { type: 'ability' });
    run(s, 0.5);
    expect(king(s).x).toBeGreaterThanOrEqual(8);
    expect(king(s).x).toBeLessThan(8.5);
  });

  it('hits everyone on the way once, 30 before armour, and throws them 1.5 cells back', () => {
    const s = night();
    put(s, 4.5, 7.5);
    const ram = foe(s, 'ram', 'west', 6);                 // at (6.5, 7.5), on the king's way
    const aside = foe(s, 'ram', 'west', 6);
    aside.x = 6.5; aside.y = 10;                          // 2.5 cells off the way
    order(s, { type: 'move', x: 1, y: 0 });
    order(s, { type: 'ability' });
    const events = run(s, 8 / 30);
    expect(hits(events, ram.id)).toEqual([{ type: 'unitHit', unitId: ram.id, amount: 18, source: { unitId: KING_ID, via: 'ability' } }]);
    expect(hits(events, aside.id)).toEqual([]);
    expect(king(s).x).toBeCloseTo(8.5);                   // he goes through the ram, not into it
    expect(king(s).y).toBeCloseTo(7.5);
    run(s, 0.3);
    expect(ram.effects).toEqual([]);
    expect(Math.hypot(ram.x - 6.5, ram.y - 7.5)).toBeGreaterThan(1.2);
  });

  it('reaches 0.9 cells to either side of the king\'s way, measured to the enemy\'s edge', () => {
    const s = night();
    put(s, 4.5, 11.5);
    const inside = foe(s, 'ram', 'west', 6);
    inside.x = 6.5; inside.y = 11.5 + 1.3;                // edge 0.85 cells from the way
    const outside = foe(s, 'ram', 'west', 6);
    outside.x = 6.5; outside.y = 11.5 - 1.45;             // edge 1.0 cells from the way
    order(s, { type: 'move', x: 1, y: 0 });
    order(s, { type: 'ability' });
    const events = run(s, 8 / 30);
    expect(hits(events, inside.id)).toHaveLength(1);
    expect(hits(events, outside.id)).toEqual([]);
  });

  it('is stronger with what strengthens the king, and ready sooner with what shortens the wait', () => {
    const mods: Record<string, ModDef> = {
      arsenal: { id: 'arsenal', stats: [{ stat: 'unit.damage', op: 'mul', value: 1.25, only: { units: ['king'] } }] },
      whirl: { id: 'whirl', stats: [{ stat: 'king.abilityCooldownSec', op: 'mul', value: 0.6 }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: ['arsenal', 'whirl'], mutations: [] } });
    emptyNight(s, world);
    put(s, 4.5, 7.5);
    const ram = foe(s, 'ram', 'west', 6, world);
    order(s, { type: 'move', x: 1, y: 0 }, world);
    order(s, { type: 'ability' }, world);
    expect(s.king.abilityCooldown).toBe(144);             // 8 s × 0.6
    const events = run(s, 8 / 30, world);
    expect(hits(events, ram.id)[0]).toMatchObject({ amount: 30 * 1.25 * 0.6 });
  });

  it('leaves the thrown unable to act until they land', () => {
    const s = night();
    put(s, 4.5, 7.5);
    const m = foe(s, 'armored', 'west', 6);
    order(s, { type: 'move', x: 1, y: 0 });
    order(s, { type: 'ability' });
    run(s, 4 / 30);
    expect(m.effects).toHaveLength(1);
    expect(m.effects[0]).toMatchObject({ kind: 'knockback' });
    const progress = m.enemy!.progress;
    run(s, 4 / 30);
    expect(m.effects).toHaveLength(1);
    expect(m.attacking).toBe(false);
    expect(m.enemy!.progress).toBe(progress);             // it does not get on along its lane meanwhile
    run(s, 5 / 30);
    expect(m.effects).toEqual([]);
    let walked = 0;                                       // on its feet again
    for (let i = 0; i < 15; i += 1) {
      const from = { x: m.x, y: m.y };
      run(s, 1 / 30);
      walked += Math.hypot(m.x - from.x, m.y - from.y);
    }
    expect(walked).toBeGreaterThan(0.3);
  });

  it('kills a marauder outright, by the ability', () => {
    const s = night();
    put(s, 4.5, 7.5);
    const m = foe(s, 'marauder', 'west', 6);
    order(s, { type: 'move', x: 1, y: 0 });
    order(s, { type: 'ability' });
    const events = run(s, 0.3);
    expect(events.filter((e) => e.type === 'unitDied')).toEqual([
      { type: 'unitDied', unitId: m.id, kind: 'marauder', x: expect.any(Number), y: expect.any(Number), source: { unitId: KING_ID, via: 'ability' } },
    ]);
  });

  it('makes the king untouchable while it lasts', () => {
    const s = night();
    order(s, { type: 'move', x: 1, y: 0 });
    order(s, { type: 'ability' });
    damageUnit(s, WORLD, KING_ID, 50, 'normal', { via: 'effect' });
    expect(king(s).hp).toBe(200);
    run(s, 8 / 30);
    damageUnit(s, WORLD, KING_ID, 50, 'normal', { via: 'effect' });
    expect(king(s).hp).toBe(200);                        // the blows of the rush's last step still miss him
    run(s, 1 / 30);
    damageUnit(s, WORLD, KING_ID, 50, 'normal', { via: 'effect' });
    expect(king(s).hp).toBe(150);
  });

  it('is ready again 8 seconds later, and at the start of every night', () => {
    const s = night();
    order(s, { type: 'ability' });
    refused(s, { type: 'ability' }, 'not-ready');
    run(s, 7.9);
    refused(s, { type: 'ability' }, 'not-ready');
    run(s, 0.1);
    order(s, { type: 'ability' });
    expect(s.king.abilityCooldown).toBe(240);
    s.spawns = [];
    run(s, 1 / 30);
    expect(s.phase).toBe('day');
    order(s, { type: 'startNight' });
    order(s, { type: 'ability' });
  });

  it('is for the night only', () => {
    const s = battle();
    refused(s, { type: 'ability' }, 'wrong-phase');
    expect(s.king.dash).toBeNull();
  });
});
