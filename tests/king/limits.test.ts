/**
 * The king is a strong fighter, not an army (plan 13): a swing takes a few of the nearest, the rush
 * grows with the castle and takes a few, and every fall of a night keeps him away longer.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { CASTLE_SPOT, KING_ID, createGame, createWorld, damageUnit, type Content, type GameEvent, type GameState, type World } from '../../src/sim';
import { emptyNight, foe, king, order, put, run } from './helpers';

const FATAL = { via: 'effect' as const };
const struck = (events: GameEvent[]) => events.filter((e) => e.type === 'unitStruck' && e.unitId === KING_ID) as Extract<GameEvent, { type: 'unitStruck' }>[];
const hitOf = (events: GameEvent[], unitId: number) => events.filter((e) => e.type === 'unitHit' && e.unitId === unitId) as Extract<GameEvent, { type: 'unitHit' }>[];

function worldWith(change: (c: Content) => Content): World {
  return createWorld(change(CONTENT), 'greenford');
}

function night(world: World, castle: 1 | 2 | 3 = 1): GameState {
  const s = createGame(world, { seed: 42 });
  s.gold = 999;
  if (castle >= 2) order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' }, world);
  if (castle >= 3) order(s, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
  emptyNight(s, world);
  return s;
}

describe('the swing of the king', () => {
  const world = worldWith((c) => ({
    ...c,
    units: { ...c.units, king: { ...c.units.king, attack: { ...c.units.king.attack, arcDeg: 360, maxTargets: 3 } } },
  }));

  it('takes no more than the weapon allows, the nearest first', () => {
    const s = night(world);
    put(s, 6.5, 7.5);
    // Five rams around him, all within reach, at growing distances.
    const foes = [0.9, 1.0, 1.1, 1.2, 1.3].map((d, i) => {
      const u = foe(s, 'ram', 'west', 6, world);
      const a = (i * 2 * Math.PI) / 5;
      u.x = 6.5 + Math.cos(a) * (d + 0.45);
      u.y = 7.5 + Math.sin(a) * (d + 0.45);
      return u;
    });
    const blow = struck(run(s, 1 / 30, world))[0];
    expect(blow.targetIds).toEqual([foes[0].id, foes[1].id, foes[2].id]);
  });

  it('takes everyone in the swing when the weapon sets no limit', () => {
    const open = worldWith((c) => ({ ...c, units: { ...c.units, king: { ...c.units.king, attack: { ...c.units.king.attack, arcDeg: 360 } } } }));
    const s = night(open);
    put(s, 6.5, 7.5);
    for (let i = 0; i < 5; i += 1) {
      const u = foe(s, 'ram', 'west', 6, open);
      const a = (i * 2 * Math.PI) / 5;
      u.x = 6.5 + Math.cos(a) * 1.4;
      u.y = 7.5 + Math.sin(a) * 1.4;
    }
    expect(struck(run(s, 1 / 30, open))[0].targetIds).toHaveLength(5);
  });
});

describe('the rush of the king', () => {
  const world = worldWith((c) => ({ ...c, king: { ...c.king!, ability: { ...c.king!.ability, damageByLevel: [10, 16, 24], maxTargets: 2 } } }));

  it('deals what the castle\'s level gives it', () => {
    for (const [level, damage] of [[1, 10], [2, 16], [3, 24]] as const) {
      const s = night(world, level);
      put(s, 13.5, 11.5);
      const e = foe(s, 'marauder', 'west', 1, world);
      e.x = 15.5; e.y = 11.5;
      order(s, { type: 'move', x: 1, y: 0 }, world);
      order(s, { type: 'ability' }, world);
      const events = run(s, 0.3, world);
      expect(hitOf(events, e.id).filter((h) => h.source.via === 'ability').map((h) => h.amount), `level ${level}`).toEqual([damage]);
    }
  });

  it('keeps the one damage of the ability when there is no table by level', () => {
    const plain = createWorld(CONTENT, 'greenford');
    const s = night(plain, 3);
    put(s, 13.5, 11.5);
    const e = foe(s, 'ram', 'west', 1, plain);
    e.x = 15.5; e.y = 11.5;
    order(s, { type: 'move', x: 1, y: 0 }, plain);
    order(s, { type: 'ability' }, plain);
    const hit = hitOf(run(s, 0.3, plain), e.id).filter((h) => h.source.via === 'ability');
    // 30 against heavy armour.
    expect(hit.map((h) => h.amount)).toEqual([30 * CONTENT.combat.damageTable.normal.heavy]);
  });

  it('hits and throws back no more than it is allowed to, those it meets first', () => {
    const s = night(world);
    put(s, 13.5, 11.5);
    const foes = [14.6, 15.4, 16.2, 17.0].map((x) => {
      const e = foe(s, 'ram', 'west', 1, world);
      e.x = x; e.y = 11.5;
      return e;
    });
    order(s, { type: 'move', x: 1, y: 0 }, world);
    order(s, { type: 'ability' }, world);
    const events = run(s, 0.3, world);
    const hit = foes.map((e) => hitOf(events, e.id).filter((h) => h.source.via === 'ability').length);
    expect(hit).toEqual([1, 1, 0, 0]);
  });
});

describe('the falls of a night', () => {
  const world = worldWith((c) => ({ ...c, king: { ...c.king!, respawnSec: 15, respawnGrowSec: 5, respawnMaxSec: 30 } }));
  const fall = (s: GameState, w: World): number => {
    damageUnit(s, w, KING_ID, 9999, 'normal', FATAL);
    run(s, 1 / 30, w);
    const ticks = s.king.respawnTicks!;
    run(s, ticks / 30, w);
    expect(s.king.onField).toBe(true);
    return ticks / 30;
  };

  it('keep him away 5 seconds longer each, up to half a minute', () => {
    const s = night(world);
    expect([fall(s, world), fall(s, world), fall(s, world), fall(s, world), fall(s, world)]).toEqual([15, 20, 25, 30, 30]);
    expect(s.king.fallsTonight).toBe(5);
  });

  it('are counted from nothing again the next night', () => {
    const s = night(world);
    fall(s, world);
    fall(s, world);
    s.spawns = [];
    run(s, 1 / 30, world);
    expect(s.phase).toBe('day');
    emptyNight(s, world);
    expect(s.king.fallsTonight).toBe(0);
    expect(fall(s, world)).toBe(15);
  });

  it('grow after what a perk makes of the wait: the Royal Court\'s 5 seconds, then 10, then 15', () => {
    const s = createGame(world, { seed: 42 });
    s.gold = 999;
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, world);
    emptyNight(s, world);
    expect([fall(s, world), fall(s, world), fall(s, world)]).toEqual([5, 10, 15]);
  });

  it('do not grow where the game does not say so', () => {
    const plain = createWorld(CONTENT, 'greenford');
    const s = night(plain);
    expect([fall(s, plain), fall(s, plain)]).toEqual([10, 10]);
    expect(king(s).hp).toBe(king(s).maxHp);
  });
});
