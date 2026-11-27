/** Plan 14b, task 2: a weapon whose blow holds the one it lands on. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  KING_ID, blowHold, createWorld, drainEvents, holdStruck, step,
  type Content, type GameState, type HoldDef, type ModDef, type SlowEffect, type UnitDef, type UnitState, type World,
} from '../../src/sim';
import { hitsOn, king, nightWith, post, put, squad } from './helpers';

const armed = (unit: UnitDef, hold: HoldDef): UnitDef => ({ ...unit, attack: { ...unit.attack, hold } });
/** The frozen game with spears that hold. */
const withHold = (hold: HoldDef, mods: Content['mods'] = {}): World =>
  createWorld({ ...CONTENT, mods, units: { ...CONTENT.units, spearman: armed(CONTENT.units.spearman, hold) } }, 'greenford');

const HOLD: HoldDef = { slowMul: 0.7, sec: 1.5, against: { trait: 'fast', slowMul: 0.4 } };
const slows = (u: UnitState): SlowEffect[] => u.effects.filter((e): e is SlowEffect => e.kind === 'slow');

/** Steps until the unit is hit, at most three seconds; the events of the step of the hit. */
function untilHit(s: GameState, world: World, unitId: number) {
  for (let i = 0; i < 90; i += 1) {
    step(s, world);
    const events = drainEvents(s);
    if (hitsOn(events, unitId).length > 0) return events;
  }
  throw new Error('nobody struck it');
}

/** Spearmen of BI1 at their post (4.5, 8.5), only the first of them striking. */
function spears(world: World): { s: GameState; a: UnitState } {
  const s = nightWith(['BI1:spearmen'], 1, world);
  const [a, ...others] = squad(s, 'BI1');
  for (const other of others) other.cooldown = 100000;
  return { s, a };
}

describe('a blade that holds', () => {
  it('slows the one it strikes for a second and a half, by the share of the weapon', () => {
    const world = withHold(HOLD);
    const { s } = spears(world);
    const m = post(s, 'ram', 4.15, 6.6, world);
    untilHit(s, world, m.id);
    expect(m.effects).toEqual([{ kind: 'slow', ticksLeft: 45, mul: 0.7 }]);
  });

  it('slows one with the weapon\'s trait by the share against it', () => {
    const world = withHold(HOLD);
    const { s } = spears(world);
    const h = post(s, 'hound', 4.15, 7.2, world);
    h.maxHp = h.hp = 1000;
    untilHit(s, world, h.id);
    expect(h.effects).toEqual([{ kind: 'slow', ticksLeft: 45, mul: 0.4 }]);
  });

  it('does nothing to one the blow killed', () => {
    const world = withHold(HOLD);
    const { s } = spears(world);
    const m = post(s, 'marauder', 4.15, 7.2, world);
    m.hp = 1;
    untilHit(s, world, m.id);
    expect(m.hp).toBe(0);
    expect(m.effects).toEqual([]);
  });

  it('lengthens the slow-down in place with the next blow', () => {
    const world = withHold(HOLD);
    const { s } = spears(world);
    const m = post(s, 'ram', 4.15, 6.6, world);
    untilHit(s, world, m.id);
    const [first] = slows(m);
    step(s, world);
    expect(first.ticksLeft).toBe(44);
    drainEvents(s);
    untilHit(s, world, m.id);
    expect(slows(m)).toEqual([{ kind: 'slow', ticksLeft: 45, mul: 0.7 }]);
    expect(slows(m)[0]).toBe(first);
  });

  it('holds nothing when the blow was turned to nothing', () => {
    const ward: ModDef = { id: 'ward', beforeUnitDamage: (_ctx, hit) => (hit.unit.side === 'enemy' ? 0 : hit.amount) };
    const world = withHold({ ...HOLD, draws: true }, { ward });
    const s = nightWith(['BI1:spearmen'], 1, world);
    s.loadout = { perks: ['ward'], mutations: [] };
    const m = post(s, 'ram', 4.15, 6.6, world);
    for (let i = 0; i < 60; i += 1) step(s, world);
    expect(drainEvents(s).some((e) => e.type === 'unitStruck')).toBe(true);
    expect(m.hp).toBe(m.maxHp);
    expect(m.effects).toEqual([]);
    expect(m.enemy!.provokedBy).toBeNull();
  });

  it('with `draws` names the striker to the one struck; without it leaves that alone', () => {
    const plain = withHold(HOLD), drawing = withHold({ ...HOLD, draws: true });
    for (const [world, expected] of [[plain, 77], [drawing, null]] as const) {
      const { s, a } = spears(world);
      const m = post(s, 'ram', 4.15, 6.6, world);
      m.enemy!.provokedBy = 77;
      holdStruck(s, world, a, world.content.units.spearman.attack, m);
      expect(m.enemy!.provokedBy).toBe(expected ?? a.id);
      expect(slows(m)).toHaveLength(1);
    }
  });

  it('is the weapon\'s, whoever holds it: the king\'s blade with a hold does the same', () => {
    const grip: ModDef = { id: 'grip', records: [{ slot: 'king.weapon', value: { ...CONTENT.units.king.attack, hold: { slowMul: 0.5, sec: 1, draws: true } } }] };
    const world = createWorld({ ...CONTENT, mods: { grip } }, 'greenford');
    const s = nightWith([], 1, world);
    s.loadout = { perks: ['grip'], mutations: [] };
    const k = put(s, 13.5, 13.5);
    const m = post(s, 'ram', 14.6, 13.5, world);
    untilHit(s, world, m.id);
    expect(m.effects).toEqual([{ kind: 'slow', ticksLeft: 30, mul: 0.5 }]);
    expect(m.enemy!.provokedBy).toBe(KING_ID);
    expect(king(s)).toBe(k);
  });
});

describe('what a blow holds with', () => {
  it('is nothing for a weapon without a hold', () => {
    const world = createWorld(CONTENT, 'greenford');
    const { s, a } = spears(world);
    const m = post(s, 'ram', 4.15, 6.6, world);
    expect(blowHold(s, world, a, CONTENT.units.spearman.attack, m)).toBeNull();
    untilHit(s, world, m.id);
    expect(m.effects).toEqual([]);
  });

  it('is the share, the steps and whether it draws', () => {
    const world = withHold({ ...HOLD, draws: true });
    const { s, a } = spears(world);
    const attack = world.content.units.spearman.attack;
    expect(blowHold(s, world, a, attack, post(s, 'ram', 2, 2, world))).toEqual({ mul: 0.7, ticks: 45, draws: true });
    expect(blowHold(s, world, a, attack, post(s, 'hound', 2, 3, world))).toEqual({ mul: 0.4, ticks: 45, draws: true });
    expect(blowHold(s, world, a, { ...attack, hold: HOLD }, post(s, 'ram', 3, 2, world))).toEqual({ mul: 0.7, ticks: 45, draws: false });
  });
});
