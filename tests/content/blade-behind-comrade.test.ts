/**
 * The owner's first recorded game, night 3, 19.8–23.0 s (found by the replay's watch for blades that
 * stand): the two east knights held their post by the east mine. One struck a hound from (27.47, 9.43),
 * the middle of cell (27, 9), give or take. The other stood at (26.98, 9.73), in cell (26, 9), after a
 * hound at (27.76, 8.34), in cell (27, 8): the straight way cuts the mine's corner (26, 8), so his way
 * went through the middle of (27, 9) — where his comrade stood and struck. A blade steps round a
 * comrade who strikes right ahead of it unless he stands beyond where it is going; and the comrade stood
 * a thousandth of a cell beyond the middle of that cell. The knight walked into his back for three
 * seconds, until the hound was killed by others.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, spawnEnemy, step, type GameState, type UnitState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');

/** An enemy that stands where it is put, strikes nobody and does not fall. */
function dummy(state: GameState, kind: string, x: number, y: number): UnitState {
  const u = spawnEnemy(state, WORLD, kind, 'east');
  u.x = x; u.y = y;
  u.speed = 0;
  u.hp = 1e9; u.maxHp = 1e9;
  u.cooldown = 1e9;
  return u;
}

function scene(): { state: GameState; behind: UnitState; front: UnitState; far: UnitState } {
  const state = createGame(WORLD, { seed: 1, loadout: { perks: ['army'], mutations: [] } });
  state.gold = 1000;
  expect(applyCommand(state, WORLD, { type: 'build', spotId: 'R2', variantId: 'goldmine' }).ok).toBe(true);
  expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BI2', variantId: 'knights' }).ok).toBe(true);
  expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BI2'], x: 26.0352798053528, y: 9.76588267099216 }).ok).toBe(true);
  state.buildings.R2.hp = 1e9;
  expect(applyCommand(state, WORLD, { type: 'startNight' }).ok).toBe(true);
  state.spawns = [{ atTick: 1_000_000, gateId: 'east', enemy: 'marauder' }];
  const [behind, front] = state.units.filter((u) => u.soldier?.squad === 'BI2').sort((a, b) => a.soldier!.slot - b.soldier!.slot);
  behind.x = 26.983; behind.y = 9.732;
  front.x = 27.465; front.y = 9.432;
  // The comrade's own hound, within his reach; and the one the knight behind is after, north of it.
  const near = dummy(state, 'hound', 27.782, 8.983);
  const far = dummy(state, 'hound', 27.761, 8.344);
  // Each is after his own, as they were: a blade keeps to the enemy it has.
  front.soldier!.targetUnit = near.id;
  behind.soldier!.targetUnit = far.id;
  return { state, behind, front, far };
}

describe('a blade whose way goes through the cell where a comrade stands and strikes', () => {
  it('steps round him and strikes within a second and a half', () => {
    const { state, behind, front, far } = scene();
    let struckAt = -1;
    for (let t = 1; t <= 90 && struckAt < 0; t += 1) {
      step(state, WORLD);
      if (t === 1) {
        // The scene is the one that was found: the comrade strikes, the knight behind is after the far hound and cannot reach it.
        expect(front.attacking).toBe(true);
        expect(behind.soldier!.targetUnit).toBe(far.id);
      }
      if (behind.attacking) struckAt = t;
    }
    expect(struckAt).toBeGreaterThan(0);
    expect(struckAt).toBeLessThanOrEqual(45);
    // And he who struck was not shoved off his ground by it.
    expect(Math.hypot(front.x - 27.465, front.y - 9.432)).toBeLessThan(0.3);
  });
});
