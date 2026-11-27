/**
 * The owner's game of 2026-10-06 (replay 524070bf), night 3. At 8.8 s (step 265) he sent the east
 * infiltrators [BA1] to hold (8.61, 9.66), by the west gate. At 9.6 s (step 288) one of them, still
 * at (23.60, 9.45) — he had walked a cell and a half — leapt at a marauder at (2.69, 9.48): 20.9 cells,
 * across the whole land. The weapon reaches six. The leap was measured from the squad's post, and the
 * post moves with the order. 108 of the 481 leaps of that game began farther than six cells from their
 * enemy. The owner: «работает классно, конечно, но я считаю что так не честно и это баг».
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, dist, drainEvents, spawnEnemy, step, type GameState, type UnitState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const REACH = CONTENT.units.infiltrator.attack.range;

function scene(): { state: GameState; men: UnitState[]; foe: UnitState } {
  const state = createGame(WORLD, { seed: 1, loadout: { perks: ['army'], mutations: [] } });
  state.gold = 1000;
  expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BA1', variantId: 'infiltrators' }).ok).toBe(true);
  expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BA1'], x: 25.28, y: 9.66 }).ok).toBe(true);
  expect(applyCommand(state, WORLD, { type: 'startNight' }).ok).toBe(true);
  state.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  const men = state.units.filter((u) => u.soldier?.squad === 'BA1');
  expect(men).toHaveLength(2);
  men[0].x = 23.6; men[0].y = 9.45;
  men[1].x = 24.3; men[1].y = 9.45;
  // The marauder by the west gate: it stands where it is put, strikes nobody and does not fall.
  const foe = spawnEnemy(state, WORLD, 'marauder', 'west');
  foe.x = 2.69; foe.y = 9.48;
  foe.speed = 0; foe.hp = 1e9; foe.maxHp = 1e9; foe.cooldown = 1e9;
  return { state, men, foe };
}

describe('an infiltrator sent to a far post', () => {
  it('the weapon reaches six cells', () => {
    expect(REACH).toBe(6);
  });

  it('does not leap from where the order found him: he walks, and leaps when the enemy is within his own reach', () => {
    const { state, men, foe } = scene();
    expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BA1'], x: 8.61, y: 9.66 }).ok).toBe(true);
    const leaps: { t: number; from: number }[] = [];
    for (let t = 1; t <= 15 * 30; t += 1) {
      step(state, WORLD);
      for (const e of drainEvents(state)) {
        if (e.type !== 'unitLeapt') continue;
        const man = men.find((m) => m.id === e.unitId)!;
        leaps.push({ t, from: dist(man, foe) });
      }
    }
    // Fifteen cells at 1.75 a second: no leap in the first seven seconds, and then they come.
    expect(leaps.length).toBeGreaterThan(0);
    expect(leaps[0].t).toBeGreaterThan(7 * 30);
    for (const l of leaps) expect(l.from).toBeLessThanOrEqual(REACH + 1e-9);
    // And the men are at their post, not where the enemy is: a leap is there and back.
    for (const m of men) expect(dist(m, { x: 8.61, y: 9.66 })).toBeLessThan(1);
  });

  it('still leaps at once at an enemy within his reach and the post\'s', () => {
    const { state, men, foe } = scene();
    foe.x = 28.5; foe.y = 9.5;
    let leapt = false;
    for (let t = 1; t <= 30 && !leapt; t += 1) {
      step(state, WORLD);
      leapt = drainEvents(state).some((e) => e.type === 'unitLeapt' && men.some((m) => m.id === e.unitId));
    }
    expect(leapt).toBe(true);
  });

  it('does not leap at an enemy near him that is not near his post: the post is what the squad guards', () => {
    const { state, men, foe } = scene();
    expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BA1'], x: 8.61, y: 9.66 }).ok).toBe(true);
    foe.x = 27.5; foe.y = 9.5;
    for (let t = 1; t <= 60; t += 1) {
      step(state, WORLD);
      expect(drainEvents(state).some((e) => e.type === 'unitLeapt' && men.some((m) => m.id === e.unitId))).toBe(false);
    }
  });
});
