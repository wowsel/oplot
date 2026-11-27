/** Plan 14b, task 3: a hound is turned only by a blow that draws. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  KING_ID, createWorld, damageUnit, digestOf, drainEvents, step,
  type GameEvent, type GameState, type HoldDef, type UnitState, type World,
} from '../../src/sim';
import { battle, build, foe, nightWith, order, put, run, squad } from './helpers';

const HOLD: HoldDef = { slowMul: 0.7, sec: 1.5, against: { trait: 'fast', slowMul: 0.4 }, draws: true };
/** The frozen game with spears that hold and draw. */
const DRAWING: World = createWorld({
  ...CONTENT,
  units: { ...CONTENT.units, spearman: { ...CONTENT.units.spearman, attack: { ...CONTENT.units.spearman.attack, hold: HOLD } } },
}, 'greenford');
const PLAIN: World = createWorld(CONTENT, 'greenford');

/** A hound on the west road that has taken the mine R1 for its prey, with health to spare. */
function houndAtMine(s: GameState, world: World): UnitState {
  const h = foe(s, 'hound', 'west', 2, world);
  h.maxHp = h.hp = 1000;
  step(s, world);
  expect(h.enemy).toMatchObject({ targetSpot: 'R1', targetUnit: null });
  return h;
}
const attacks = (events: GameEvent[], unitId: number, spotId: string): number =>
  events.filter((e) => e.type === 'unitAttacked' && e.unitId === unitId && e.spotId === spotId).length;

describe('a hound hurt by a blow that does not draw', () => {
  it('runs on to its prey whoever hurt it: the king, a shieldbearer, an arrow, a tower', () => {
    const s = nightWith(['R1:goldmine', 'BI2:shieldbearers', 'BA1:bowmen', 'T3:arrowtower'], 1, PLAIN);
    put(s, 4.5, 7.5);
    const h = houndAtMine(s, PLAIN);
    const [shield] = squad(s, 'BI2'), [bow] = squad(s, 'BA1');
    for (const source of [{ unitId: KING_ID }, { unitId: shield.id }, { unitId: bow.id }, { spotId: 'T3' }]) {
      expect(damageUnit(s, PLAIN, h.id, 1, 'normal', { ...source, via: 'attack' })).toBe(1);
      expect(h.enemy!.provokedBy).toBeNull();
      step(s, PLAIN);
      expect(h.enemy).toMatchObject({ targetSpot: 'R1', targetUnit: null, provokedBy: null });
    }
  });

  it('keeps biting the mine while shieldbearers strike it', () => {
    const s = nightWith(['R1:goldmine', 'BI1:shieldbearers'], 1, PLAIN);
    s.squads.BI1.post = { x: 3.5, y: 7.5 };
    for (const [i, u] of squad(s, 'BI1').entries()) { u.x = 3.2 + i * 0.3; u.y = 7.3 + (i % 2) * 0.5; }
    const h = houndAtMine(s, PLAIN);
    const events = run(s, 6, PLAIN);
    const blows = events.filter((e) => e.type === 'unitHit' && e.unitId === h.id);
    expect(blows.length).toBeGreaterThan(3);
    expect(h.enemy).toMatchObject({ targetSpot: 'R1', targetUnit: null, provokedBy: null });
    expect(attacks(events, h.id, 'R1')).toBeGreaterThan(5);
    expect(squad(s, 'BI1').every((u) => u.hp === u.maxHp)).toBe(true);
  });
});

describe('a hound struck by a blade that draws', () => {
  /** Spearmen at their post south of the west road, a hound brought to them. */
  function struck(): { s: GameState; h: UnitState; striker: UnitState } {
    const s = nightWith(['R1:goldmine', 'BI1:spearmen'], 1, DRAWING);
    const [a, ...others] = squad(s, 'BI1');
    for (const other of others) other.cooldown = 100000;
    const h = houndAtMine(s, DRAWING);
    h.x = 4.15; h.y = 7.3;
    for (let i = 0; i < 60 && h.enemy!.provokedBy === null; i += 1) step(s, DRAWING);
    expect(h.enemy!.provokedBy).toBe(a.id);
    drainEvents(s);
    return { s, h, striker: a };
  }

  it('turns on the striker from the next step, slowed, and fights him', () => {
    const { s, h, striker } = struck();
    expect(h.effects).toEqual([{ kind: 'slow', ticksLeft: 45, mul: 0.4 }]);
    step(s, DRAWING);
    expect(h.enemy).toMatchObject({ targetUnit: striker.id, targetSpot: null });
    striker.cooldown = 100000;
    const events = run(s, 3, DRAWING);
    expect(events.some((e) => e.type === 'unitStruck' && e.unitId === h.id && e.targetIds.includes(striker.id))).toBe(true);
    expect(attacks(events, h.id, 'R1')).toBe(0);
    expect(striker.hp).toBeLessThan(striker.maxHp);
  });

  it('goes back to its prey on the very step the striker falls', () => {
    const { s, h, striker } = struck();
    step(s, DRAWING);
    expect(h.enemy!.targetUnit).toBe(striker.id);
    for (const u of squad(s, 'BI1')) u.cooldown = 100000;
    striker.hp = 0;
    s.units = s.units.filter((u) => u.id !== striker.id);
    step(s, DRAWING);
    expect(h.enemy).toMatchObject({ targetUnit: null, targetSpot: 'R1', mode: 'chase', provokedBy: null });
  });

  it('goes back to its prey when the striker is carried further than four cells off', () => {
    const { s, h, striker } = struck();
    step(s, DRAWING);
    for (const u of squad(s, 'BI1')) u.cooldown = 100000;
    striker.x = h.x + 4.2; striker.y = h.y;
    step(s, DRAWING);
    expect(h.enemy).toMatchObject({ targetUnit: null, targetSpot: 'R1', mode: 'chase', provokedBy: null });
  });
});

describe('a night with hounds and spearmen that hold', () => {
  it('is one night for one seed, step for step', () => {
    const play = (): string[] => {
      const s = battle(DRAWING, 9);
      build(s, ['R1:goldmine', 'BI1:spearmen', 'T3:arrowtower'], 1, DRAWING);
      s.day = 5;
      order(s, { type: 'startNight' }, DRAWING);
      const out: string[] = [];
      for (let i = 0; i < 2400 && s.phase === 'night'; i += 1) {
        step(s, DRAWING);
        out.push(digestOf(s) + JSON.stringify(s.events.splice(0)));
      }
      return out;
    };
    const a = play();
    expect(a.length).toBeGreaterThan(600);
    expect(a.some((line) => line.includes('"kind":"hound"'))).toBe(true);
    expect(play()).toEqual(a);
  });
});
