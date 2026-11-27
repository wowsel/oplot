import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, KING_ID, createGame, createWorld, damageUnit, type ModDef } from '../../src/sim';
import { WORLD, battle, emptyNight, king, order, put, refused, run, withMods } from './helpers';

const FATAL = { via: 'effect' as const };

describe('the fall of the king', () => {
  it('takes him off the field, and 10 seconds later he is back at the starting point in full health', () => {
    const s = battle();
    emptyNight(s);
    put(s, 4.5, 7.5);
    damageUnit(s, WORLD, KING_ID, 9999, 'normal', FATAL);
    const events = run(s, 1 / 30);
    expect(events).toEqual([
      { type: 'unitHit', unitId: KING_ID, amount: 200, source: FATAL },
      { type: 'unitDied', unitId: KING_ID, kind: 'king', x: 4.5, y: 7.5, source: FATAL },
      { type: 'kingFell', source: FATAL },
    ]);
    expect(s.units).toEqual([]);
    expect(s.king).toMatchObject({ onField: false, respawnTicks: 300 });

    expect(run(s, 9.9)).toEqual([]);
    expect(s.king.onField).toBe(false);
    expect(run(s, 0.1)).toEqual([{ type: 'kingReturned' }]);
    expect(king(s)).toMatchObject({ id: KING_ID, x: 13, y: 9.5, hp: 200 });
    expect(s.king).toMatchObject({ onField: true, respawnTicks: null, abilityCooldown: 0, felledBy: null });
  });

  it('takes 5 seconds with the Royal Court', () => {
    const s = battle();
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    emptyNight(s);
    damageUnit(s, WORLD, KING_ID, 9999, 'normal', FATAL);
    run(s, 1 / 30);
    expect(s.king.respawnTicks).toBe(150);
    run(s, 5);
    expect(s.king.onField).toBe(true);
  });

  it('lasts until the morning when a modifier says the king does not return', () => {
    const mods: Record<string, ModDef> = { fragile: { id: 'fragile', flags: ['kingStaysFallen'] } };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['fragile'] } });
    emptyNight(s, world);
    damageUnit(s, world, KING_ID, 9999, 'normal', FATAL);
    run(s, 30, world);
    expect(s.king).toMatchObject({ onField: false, respawnTicks: null });
    s.spawns = [];
    run(s, 1 / 30, world);
    expect(s.phase).toBe('day');
    expect(king(s)).toMatchObject({ x: 13, y: 9.5, hp: 200 });
  });

  it('does not end the night: the night ends when the enemies are gone, or the castle falls', () => {
    const s = battle();
    order(s, { type: 'startNight' });                     // night 1: six marauders from the west
    damageUnit(s, WORLD, KING_ID, 9999, 'normal', FATAL);
    run(s, 5);
    expect(s.phase).toBe('night');
    expect(s.king.onField).toBe(false);
  });

  it('keeps the direction the player holds, and refuses the ability, while he is away', () => {
    const s = battle();
    emptyNight(s);
    damageUnit(s, WORLD, KING_ID, 9999, 'normal', FATAL);
    run(s, 1 / 30);
    order(s, { type: 'move', x: 1, y: 0 });
    refused(s, { type: 'ability' }, 'king-down');
    run(s, 10.5);
    expect(king(s).x).toBeGreaterThan(13);                // he walks on as soon as he is back
  });
});

describe('the morning', () => {
  it('heals the king where he stands and makes his ability ready', () => {
    const s = battle();
    emptyNight(s);
    put(s, 20.5, 11.5);
    damageUnit(s, WORLD, KING_ID, 120, 'normal', FATAL);
    order(s, { type: 'ability' });
    run(s, 1);
    s.spawns = [];
    run(s, 1 / 30);
    expect(s.phase).toBe('day');
    expect(king(s).hp).toBe(200);
    expect(king(s).x).toBeGreaterThan(20);
    expect(s.king).toMatchObject({ abilityCooldown: 0, dash: null });
  });

  it('finds him back even when he fell on the very step the night ended', () => {
    const s = battle();
    emptyNight(s);
    s.spawns = [];
    damageUnit(s, WORLD, KING_ID, 9999, 'normal', FATAL);
    const events = run(s, 1 / 30);
    expect(events.map((e) => e.type)).toEqual(['unitHit', 'unitDied', 'kingFell', 'nightEnded', 'income', 'dayStarted']);
    expect(king(s)).toMatchObject({ x: 13, y: 9.5, hp: 200 });
    expect(s.king).toMatchObject({ onField: true, respawnTicks: null });
  });
});
