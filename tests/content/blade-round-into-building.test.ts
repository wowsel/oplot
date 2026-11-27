/**
 * The owner's game of 2026-10-06 (replay 524070bf), night 6, 13.8–24.0 s, the west shieldbearers by
 * the mine R1 (cell (5, 8), just north of the road). Two of the three stood on the road and struck:
 * (4.57, 9.21) and (4.43, 9.84). The third stood at (5.09, 9.00) — under the mine's south face, a
 * step behind them — after a marauder at (3.12, 9.44) beyond the line. A blade goes round the line
 * of those who strike by the side fewer of them stand on, by the left when they stand evenly: here
 * that was the north, where the mine's corner and the comrade's shoulder leave no room for a man. He
 * walked into that pocket for ten seconds; the south side of the road was open all the while.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, spawnEnemy, step, type GameState, type UnitState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');

/** An enemy that stands where it is put, strikes nobody and does not fall. */
function dummy(state: GameState, kind: string, x: number, y: number): UnitState {
  const u = spawnEnemy(state, WORLD, kind, 'west');
  u.x = x; u.y = y;
  u.speed = 0;
  u.hp = 1e9; u.maxHp = 1e9;
  u.cooldown = 1e9;
  return u;
}

function scene(): { state: GameState; behind: UnitState; north: UnitState; south: UnitState; far: UnitState } {
  const state = createGame(WORLD, { seed: 1 });
  state.gold = 1000;
  expect(applyCommand(state, WORLD, { type: 'build', spotId: 'R1', variantId: 'goldmine' }).ok).toBe(true);
  expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BI1', variantId: 'shieldbearers' }).ok).toBe(true);
  expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BI1'], x: 5.8, y: 9.45 }).ok).toBe(true);
  state.buildings.R1.hp = 1e9;
  expect(applyCommand(state, WORLD, { type: 'startNight' }).ok).toBe(true);
  state.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  const [north, behind, south] = state.units.filter((u) => u.soldier?.squad === 'BI1').sort((a, b) => a.soldier!.slot - b.soldier!.slot);
  for (const u of [north, behind, south]) { u.hp = 1e9; u.maxHp = 1e9; }
  north.x = 4.57; north.y = 9.21;
  behind.x = 5.09; behind.y = 9.0;
  south.x = 4.43; south.y = 9.84;
  const a = dummy(state, 'marauder', 3.58, 9.13);
  const b = dummy(state, 'armored', 3.15, 10.06);
  const far = dummy(state, 'marauder', 3.12, 9.44);
  north.soldier!.targetUnit = a.id;
  south.soldier!.targetUnit = b.id;
  behind.soldier!.targetUnit = far.id;
  return { state, behind, north, south, far };
}

describe('a blade behind the line of its squad, under the corner of a building', () => {
  it('goes round the line by the side that is open and strikes within three seconds', () => {
    const { state, behind, north, south, far } = scene();
    let struckAt = -1;
    for (let t = 1; t <= 150 && struckAt < 0; t += 1) {
      step(state, WORLD);
      if (t === 1) {
        // The scene is the one that was found: the two strike, the third is after the far marauder and cannot reach it.
        expect(north.attacking).toBe(true);
        expect(south.attacking).toBe(true);
        expect(behind.attacking).toBe(false);
        expect(behind.soldier!.targetUnit).toBe(far.id);
      }
      if (behind.attacking) struckAt = t;
    }
    expect(struckAt).toBeGreaterThan(0);
    expect(struckAt).toBeLessThanOrEqual(90);
    // And those who struck were not shoved off their ground by it.
    expect(Math.hypot(north.x - 4.57, north.y - 9.21)).toBeLessThan(0.3);
    expect(Math.hypot(south.x - 4.43, south.y - 9.84)).toBeLessThan(0.3);
  });
});
