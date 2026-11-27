/** Plan 15: the arrows of «Королевский лук» turn the raiders they hurt on the king. */
import { describe, expect, it } from 'vitest';
import { CONTENT as GAME, STR } from '../../src/content';
import { KING_ID, applyCommand, damageUnit, dist, kingOf, kingWeapon, step, type GameState, type UnitState } from '../../src/sim';
import { WORLD, foe, night } from './fixtures';

const HIT = { via: 'effect' } as const;
/** The king at a place of the test's own, far from his own walls; he stands still unless told. */
function kingAt(s: GameState, x = 13, y = 13): UnitState {
  const u = kingOf(s)!;
  u.x = x; u.y = y;
  return u;
}
const steps = (s: GameState, n: number): void => { for (let i = 0; i < n; i += 1) step(s, WORLD); };
/** Plays until the enemy has been hurt, twenty steps at the most. */
function untilHurt(s: GameState, u: UnitState): void {
  const hp = u.hp;
  for (let i = 0; i < 20 && u.hp === hp; i += 1) step(s, WORLD);
  expect(u.hp).toBeLessThan(hp);
}

describe('«Королевский лук»: the arrow draws', () => {
  it('turns a marauder it hurts on the king from beyond the marauder\'s own sense', () => {
    const s = night(['royalBow']);
    const king = kingAt(s);
    const m = foe(s, 'marauder', king.x + 4.5, king.y, 1000);
    expect(dist(m, king)).toBeGreaterThan(WORLD.content.combat.peopleSense);
    step(s, WORLD);
    expect(m.enemy!.targetUnit).toBeNull();
    untilHurt(s, m);
    expect(m.enemy!.drawn).toEqual({ by: KING_ID, leash: 6 });
    step(s, WORLD);
    expect(m.enemy).toMatchObject({ targetUnit: KING_ID, mode: 'chase' });
    // It comes for him: nearer with every second.
    const before = dist(m, king);
    steps(s, 30);
    expect(dist(m, king)).toBeLessThan(before - 0.5);
  });

  it('turns an armoured one and the chief as well', () => {
    for (const kind of ['armored', 'chief']) {
      const s = night(['royalBow']);
      const king = kingAt(s);
      const e = foe(s, kind, king.x + 4.3, king.y, 100000);
      untilHurt(s, e);
      step(s, WORLD);
      expect(e.enemy!.targetUnit, kind).toBe(KING_ID);
    }
  });

  it('turns neither a hound nor a ram', () => {
    for (const kind of ['hound', 'ram']) {
      const s = night(['royalBow']);
      const king = kingAt(s);
      const e = foe(s, kind, king.x + 4.3, king.y, 100000);
      untilHurt(s, e);
      steps(s, 2);
      expect(e.enemy!.drawn, kind).toBeUndefined();
      expect(e.enemy!.targetUnit, kind).toBeNull();
      expect(e.enemy!.provokedBy, kind).toBeNull();
    }
  });

  it('takes a marauder off the building it is breaking', () => {
    const s = night(['royalBow'], [['M2', 'windmill']]);
    const king = kingAt(s, 16.5, 14.6);
    const m = foe(s, 'marauder', 16.5, 11.3, 1000);
    m.enemy!.targetSpot = 'M2';
    m.enemy!.mode = 'chase';
    expect(dist(m, king)).toBeGreaterThan(WORLD.content.combat.peopleSense);
    untilHurt(s, m);
    step(s, WORLD);
    expect(m.enemy).toMatchObject({ targetSpot: null, targetUnit: KING_ID });
  });

  it('lets the king go once he is more than six cells away, and keeps no grudge', () => {
    const s = night(['royalBow']);
    const king = kingAt(s);
    const m = foe(s, 'marauder', king.x + 4.5, king.y, 1000);
    untilHurt(s, m);
    step(s, WORLD);
    expect(m.enemy!.targetUnit).toBe(KING_ID);
    // He is put seven cells off, out of the bow's reach too: no new arrow renews the draw.
    king.x = m.x - 7;
    s.projectiles = [];
    king.cooldown = 1000;
    step(s, WORLD);
    expect(m.enemy!.targetUnit).toBeNull();
    expect(m.enemy!.drawn).toBeUndefined();
    // Back within the leash but beyond the marauder's sense, and not shooting: it does not come.
    king.x = m.x - 5;
    steps(s, 3);
    expect(m.enemy!.targetUnit).toBeNull();
  });

  it('drops the grudge when the king falls', () => {
    const s = night(['royalBow']);
    const king = kingAt(s);
    const m = foe(s, 'marauder', king.x + 4.5, king.y, 1000);
    untilHurt(s, m);
    damageUnit(s, WORLD, KING_ID, 1e9, 'normal', HIT);
    steps(s, 2);
    expect(m.enemy!.drawn).toBeUndefined();
    expect(m.enemy!.targetUnit).toBeNull();
  });

  it('does not send a marauder round a standing wall: shot over the wall, it stays at the wall', () => {
    const s = night(['royalBow'], [['W1', 'wall']]);
    const king = kingAt(s, 9.5, 7.5);
    const m = foe(s, 'marauder', 5.5, 7.5, 1000);
    untilHurt(s, m);
    steps(s, 3);
    expect(m.enemy!.targetUnit).toBeNull();
    expect(m.enemy!.drawn).toBeUndefined();
    void king;
  });

  it('is the bow\'s own: a king with his blade draws nobody from afar', () => {
    const s = night([]);
    const king = kingAt(s);
    const m = foe(s, 'marauder', king.x + 4.5, king.y, 1000);
    steps(s, 20);
    expect(m.enemy!.drawn).toBeUndefined();
    expect(kingWeapon(s, WORLD, WORLD.content.king!).draws).toBeUndefined();
  });

  it('holds the king\'s own feet after a shot: for 0.8 s he walks at a fifth of his speed', () => {
    const walked = (perks: string[]): number => {
      const s = night(perks);
      const king = kingAt(s);
      const m = foe(s, 'marauder', king.x + 4, king.y, 100000);
      m.speed = 0;
      step(s, WORLD);
      const from = king.x;
      // He walks away from it for the 0.8 s between two shots.
      for (let i = 0; i < 23; i += 1) { expect(applyCommand(s, WORLD, { type: 'move', x: -1, y: 0 })).toEqual({ ok: true }); step(s, WORLD); }
      return from - king.x;
    };
    const free = walked([]), held = walked(['royalBow']);
    expect(free).toBeGreaterThan(2);
    expect(held).toBeGreaterThan(free * 0.15);
    expect(held).toBeLessThan(free * 0.3);
    const s = night(['royalBow']);
    const king = kingAt(s);
    foe(s, 'marauder', king.x + 4, king.y, 100000).speed = 0;
    step(s, WORLD);
    expect(king.effects).toHaveLength(1);
    expect(king.effects[0]).toMatchObject({ kind: 'slow', mul: 0.2 });
    expect(Math.abs(king.effects[0].ticksLeft - 24)).toBeLessThanOrEqual(1);
  });

  it('is written in the data of the game and told to the player', () => {
    const bow = GAME.mods.royalBow.records!.find((r) => r.slot === 'king.weapon')!.value as { range: number; draws?: { behaviours: string[]; leash: number } };
    expect(bow.draws).toEqual({ behaviours: ['raider'], leash: bow.range + 1 });
    expect(GAME.units.chief.behaviour).toBe('raider');
    expect(STR['perk.royalBow.desc']).toContain('идут на короля');
    expect(STR['perk.royalBow.desc']).toContain('0,8 с');
    expect((bow as { recoil?: unknown }).recoil).toEqual({ slowMul: 0.2, sec: 0.8 });
  });
});
