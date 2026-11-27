/** Plan 14b: a blade that prefers some enemies, and dashes at the one it goes for. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { createWorld, drainEvents, isStunned, speedOf, step, type GameState, type UnitAttackDef, type UnitState, type World } from '../../src/sim';
import { hitsOn, nightWith, post, squad } from './helpers';

const STEP = 1 / 30;
/** The frozen game with other spears. */
const withSpear = (over: Partial<UnitAttackDef>, preferNearer?: number): World => createWorld({
  ...CONTENT,
  combat: { ...CONTENT.combat, ...(preferNearer === undefined ? {} : { preferNearer }) },
  units: { ...CONTENT.units, spearman: { ...CONTENT.units.spearman, attack: { ...CONTENT.units.spearman.attack, ...over } } },
}, 'greenford');

const PLAIN = withSpear({});
const PREFER = withSpear({ prefer: [{ trait: 'fast' }] }, 2);
const CHARGE = withSpear({ charge: { range: 4, speed: 5, stunSec: 0.6, cooldownSec: 6 }, hold: { slowMul: 0.7, sec: 1.5 } });
const dashing = (u: UnitState): boolean => u.effects.some((e) => e.kind === 'charge');

/** Spearmen of BI1 at the post (4.5, 8.5); only the first of them, at (4.15, 8.15), is left on the field. */
function lone(world: World): { s: GameState; a: UnitState } {
  const s = nightWith(['BI1:spearmen'], 1, world);
  const [a, ...others] = squad(s, 'BI1');
  s.units = s.units.filter((u) => !others.includes(u));
  return { s, a };
}

describe('a blade that prefers the fast', () => {
  it('goes for a hound two cells further off than a marauder; without the preference, for the marauder', () => {
    for (const [world, wants] of [[PREFER, 'hound'], [PLAIN, 'marauder']] as const) {
      const { s, a } = lone(world);
      const m = post(s, 'marauder', 4.15, 6.9, world);    // 1.25 cells from him
      const h = post(s, 'hound', 4.15, 5.4, world);       // 2.75 cells from him
      step(s, world);
      expect(a.soldier!.targetUnit).toBe(wants === 'hound' ? h.id : m.id);
    }
  });

  it('by so many cells and no more: a hound further off than that is left for the marauder at hand', () => {
    const { s, a } = lone(withSpear({ prefer: [{ trait: 'fast' }] }, 1));
    // The count is of what each has left to the castle (to the east): the marauder 7.85 cells, the hound 9.1.
    const m = post(s, 'marauder', 4.15, 6.9, PREFER);
    post(s, 'hound', 2.9, 6.9, PREFER);
    // Not busy yet, he takes the nearer by the count; busy with it, he lets it go for the hound all the same.
    const world = withSpear({ prefer: [{ trait: 'fast' }] }, 1);
    step(s, world);
    expect(a.soldier!.targetUnit).toBe(m.id);
  });

  it('busy with a marauder, lets it go for a hound that comes within its sense and its leash', () => {
    const { s, a } = lone(PREFER);
    const m = post(s, 'marauder', 4.15, 7.2, PREFER);
    m.maxHp = m.hp = 1000;
    for (let i = 0; i < 20; i += 1) step(s, PREFER);
    expect(a.soldier!.targetUnit).toBe(m.id);
    const h = post(s, 'hound', 5.5, 6.6, PREFER);
    h.maxHp = h.hp = 1000;
    step(s, PREFER);
    expect(a.soldier!.targetUnit).toBe(h.id);
    // And does not go back to the marauder while the hound is there.
    for (let i = 0; i < 60; i += 1) step(s, PREFER);
    expect(a.soldier!.targetUnit).toBe(h.id);
    // A hound out of the squad's leash is nobody's.
    h.x = 4.5; h.y = 3.5;
    step(s, PREFER);
    expect(a.soldier!.targetUnit).toBe(m.id);
  });

  it('takes any enemy when there is none it prefers', () => {
    const { s, a } = lone(PREFER);
    const r = post(s, 'ram', 4.15, 6.4, PREFER);
    step(s, PREFER);
    expect(a.soldier!.targetUnit).toBe(r.id);
  });
});

describe('a blade that dashes', () => {
  it('dashes at an enemy within four cells of it at five cells a second, and its blow stuns and holds', () => {
    const { s, a } = lone(CHARGE);
    const r = post(s, 'ram', 4.15, 4.6, CHARGE);          // 3.55 cells from him, 3.9 from the post
    step(s, CHARGE);
    expect(a.soldier).toMatchObject({ targetUnit: r.id, chargeWait: 179 });
    expect(dashing(a)).toBe(true);
    expect(speedOf(a)).toBe(5);
    const [x, y] = [a.x, a.y];
    step(s, CHARGE);
    expect(Math.hypot(a.x - x, a.y - y)).toBeCloseTo(5 * STEP, 6);
    drainEvents(s);
    let steps = 2;
    for (; steps < 40 && hitsOn(drainEvents(s), r.id).length === 0; steps += 1) step(s, CHARGE);
    // 3.55 cells less the ram's edge and the spear's length, at five cells a second: about a third of a second.
    expect(steps).toBeLessThanOrEqual(14);
    expect(dashing(a)).toBe(false);
    expect(speedOf(a)).toBe(CONTENT.units.spearman.speed);
    expect(r.effects).toEqual([{ kind: 'slow', ticksLeft: 45, mul: 0.7 }, { kind: 'stun', ticksLeft: 18 }]);
    expect(isStunned(r)).toBe(true);
  });

  it('does not dash again for six seconds: it walks to the next enemy, and its blow there stuns nobody', () => {
    const { s, a } = lone(CHARGE);
    const r = post(s, 'ram', 4.15, 4.6, CHARGE);
    for (let i = 0; i < 30; i += 1) step(s, CHARGE);
    expect(r.effects.some((e) => e.kind === 'stun')).toBe(true);
    r.hp = 0;
    s.units = s.units.filter((u) => u !== r);
    const next = post(s, 'ram', 6.6, 6.2, CHARGE);
    const walked: number[] = [];
    for (let i = 0; i < 60; i += 1) {
      const [x, y] = [a.x, a.y];
      step(s, CHARGE);
      walked.push(Math.hypot(a.x - x, a.y - y));
      expect(dashing(a)).toBe(false);
    }
    expect(Math.max(...walked)).toBeLessThanOrEqual(CONTENT.units.spearman.speed * STEP + 1e-9);
    expect(next.hp).toBeLessThan(next.maxHp);
    expect(next.effects.some((e) => e.kind === 'stun')).toBe(false);
    // Six seconds from the start of the first dash it may dash again.
    for (let i = 0; i < 90; i += 1) step(s, CHARGE);
    expect(a.soldier!.chargeWait).toBe(0);
  });

  it('does not dash at one already within its reach, and stuns nobody by a plain blow', () => {
    const { s, a } = lone(CHARGE);
    const r = post(s, 'ram', 4.15, 6.6, CHARGE);          // its edge 1.1 from him
    for (let i = 0; i < 40; i += 1) { step(s, CHARGE); expect(dashing(a)).toBe(false); }
    expect(r.hp).toBeLessThan(r.maxHp);
    expect(r.effects.some((e) => e.kind === 'stun')).toBe(false);
    expect(a.soldier!.chargeWait ?? 0).toBe(0);
  });

  it('keeps to its squad\'s leash: no dash at an enemy within four cells of it but further than that from the post', () => {
    const { s, a } = lone(CHARGE);
    post(s, 'ram', 4.15, 4.3, CHARGE);                    // 3.85 cells from him, 4.2 from the post
    for (let i = 0; i < 30; i += 1) step(s, CHARGE);
    expect(a.soldier).toMatchObject({ targetUnit: null });
    expect(dashing(a)).toBe(false);
    expect([a.x, a.y]).toEqual([4.15, 8.15]);
  });

  it('does not dash across a ridge: it goes round the rocks by the way every soldier takes, only faster', () => {
    const { s, a } = lone(CHARGE);
    s.squads.BI1.post = { x: 6.2, y: 10.5 };
    a.x = 6.2; a.y = 10.5;
    const r = post(s, 'ram', 8.6, 10.5, CHARGE);          // 2.4 cells off, beyond the rocks of column 7 (rows 9 to 13)
    let fastest = 0;
    for (let i = 0; i < 60 && r.hp === r.maxHp; i += 1) {
      const [x, y] = [a.x, a.y];
      step(s, CHARGE);
      fastest = Math.max(fastest, Math.hypot(a.x - x, a.y - y));
      // Never in the rock.
      expect(Math.floor(a.x) === 7 && a.y >= 9, `at ${a.x}, ${a.y}`).toBe(false);
    }
    expect(r.hp).toBeLessThan(r.maxHp);
    expect(fastest).toBeCloseTo(5 * STEP, 6);
    expect(a.y).toBeLessThan(10.5);
  });

  it('does not go for an enemy the way to whom is too long, dash or no dash', () => {
    const { s, a } = lone(CHARGE);
    s.squads.BI1.post = { x: 6.2, y: 12.5 };
    a.x = 6.2; a.y = 12.5;
    post(s, 'ram', 8.6, 12.5, CHARGE);                    // 2.4 cells off, but the way round the rocks is over eight cells
    for (let i = 0; i < 30; i += 1) step(s, CHARGE);
    expect(a.soldier!.targetUnit).toBeNull();
    expect(dashing(a)).toBe(false);
    // He is at his own place by the post, and has not set out.
    expect(a.x).toBeLessThan(6.3);
    expect(a.y).toBeGreaterThan(12);
  });

  it('ends its dash when the one it dashed at is gone, and walks back as any soldier', () => {
    const { s, a } = lone(CHARGE);
    const r = post(s, 'ram', 4.15, 4.6, CHARGE);
    step(s, CHARGE);
    step(s, CHARGE);
    expect(dashing(a)).toBe(true);
    r.hp = 0;
    s.units = s.units.filter((u) => u !== r);
    step(s, CHARGE);
    expect(dashing(a)).toBe(false);
    const [x, y] = [a.x, a.y];
    step(s, CHARGE);
    expect(Math.hypot(a.x - x, a.y - y)).toBeCloseTo(CONTENT.units.spearman.speed * STEP, 6);
    for (let i = 0; i < 60; i += 1) step(s, CHARGE);
    expect([Math.round(a.x * 100) / 100, Math.round(a.y * 100) / 100]).toEqual([4.15, 8.15]);
  });
});

describe('a stunned enemy', () => {
  it('neither walks nor strikes until it comes to, and then goes on', () => {
    const s = nightWith(['R1:goldmine'], 1, PLAIN);
    const h = post(s, 'hound', 3.4, 6.5, PLAIN);          // at the mine
    h.speed = CONTENT.units.hound.speed;
    for (let i = 0; i < 30; i += 1) step(s, PLAIN);
    expect(h.attacking).toBe(true);
    drainEvents(s);
    h.effects.push({ kind: 'stun', ticksLeft: 18 });
    const hp = s.buildings.R1.hp;
    const [x, y] = [h.x, h.y];
    for (let i = 0; i < 18; i += 1) { step(s, PLAIN); expect(h.attacking).toBe(false); }
    expect(s.buildings.R1.hp).toBe(hp);
    expect([h.x, h.y]).toEqual([x, y]);
    expect(h.effects).toEqual([]);
    for (let i = 0; i < 30; i += 1) step(s, PLAIN);
    expect(s.buildings.R1.hp).toBeLessThan(hp);
  });
});
