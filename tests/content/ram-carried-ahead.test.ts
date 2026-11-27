/**
 * The owner's game of 2026-10-06 (replay 524070bf), night 10, 15.3–22.3 s, the east gate. A ram walks
 * at 0.75 of a cell a second; the hounds that came out behind it run at 2.5 and shoved it along — in
 * three seconds it was at (27.06, 8.84), touching the mine R2, four and a half cells down its lane,
 * while its place along the lane, counted at its own pace, was 2.27. The buildings beside a lane are
 * taken when the enemy's place is level with them, and the point it walks to is a little ahead of
 * that place: so the ram at the mine did not take the mine and wanted to walk back, east, through the
 * pack behind it. It stood there, struck nothing, and was killed.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, spawnEnemy, step } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');

describe('a ram shoved down its lane faster than it walks', () => {
  it('is where it stands: it takes the mine it has been carried to and strikes it', () => {
    const state = createGame(WORLD, { seed: 1 });
    state.gold = 1000;
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'R2', variantId: 'goldmine' }).ok).toBe(true);
    state.buildings.R2.hp = 1e9;
    expect(applyCommand(state, WORLD, { type: 'startNight' }).ok).toBe(true);
    state.spawns = [{ atTick: 1_000_000, gateId: 'east', enemy: 'marauder' }];
    const ram = spawnEnemy(state, WORLD, 'ram', 'east');
    ram.x = 27.06; ram.y = 8.84;
    ram.enemy!.progress = 2.27;
    ram.enemy!.offset = -0.56;
    let struckAt = -1, east = ram.x;
    for (let t = 1; t <= 150 && struckAt < 0; t += 1) {
      step(state, WORLD);
      east = Math.max(east, ram.x);
      if (ram.attacking && ram.enemy!.targetSpot === 'R2') struckAt = t;
    }
    expect(struckAt).toBeGreaterThan(0);
    expect(struckAt).toBeLessThanOrEqual(30);
    // And it did not walk back up the lane first.
    expect(east).toBeLessThan(27.2);
  });

  it('keeps its counted place when it merely lags behind it', () => {
    const state = createGame(WORLD, { seed: 1 });
    expect(applyCommand(state, WORLD, { type: 'startNight' }).ok).toBe(true);
    state.spawns = [{ atTick: 1_000_000, gateId: 'east', enemy: 'marauder' }];
    const ram = spawnEnemy(state, WORLD, 'ram', 'east');
    ram.x = 30.5; ram.y = 9.5;
    ram.enemy!.progress = 3;
    step(state, WORLD);
    expect(ram.enemy!.progress).toBe(3);
  });
});
