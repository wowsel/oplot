/**
 * The owner's game of 2026-10-06 (replay 524070bf), night 7, 4.9–10.5 s, the west gate. A ram at
 * (3.84, 10.48), a cell and a half short of being level with the mine R1, with three shieldbearers on
 * the road before it, striking it: (3.95, 9.19), (4.53, 10.18), (4.09, 9.77). A ram goes for nobody;
 * one who strikes holds his ground against one who walks; so the ram stood, struck nothing, and was
 * killed where it stood. «Таран не знал, что ему делать рядом с щитоносцами, и просто стоял.»
 * Decided: a ram is a siege engine and men do not hold it with their bodies — they give way to it and
 * go on striking it.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, cellIndex, createGame, createWorld, drainEvents, frameOf, spawnEnemy, step, type GameState, type UnitState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const AT = [[3.95, 9.19], [4.53, 10.18], [4.09, 9.77]] as const;

function scene(withMen: boolean): { state: GameState; ram: UnitState; men: UnitState[] } {
  const state = createGame(WORLD, { seed: 1 });
  state.gold = 1000;
  expect(applyCommand(state, WORLD, { type: 'build', spotId: 'R1', variantId: 'goldmine' }).ok).toBe(true);
  state.buildings.R1.hp = 1e9;
  if (withMen) {
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BI1', variantId: 'shieldbearers' }).ok).toBe(true);
    expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BI1'], x: 5.8, y: 9.45 }).ok).toBe(true);
  }
  expect(applyCommand(state, WORLD, { type: 'startNight' }).ok).toBe(true);
  state.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  const ram = spawnEnemy(state, WORLD, 'ram', 'west');
  ram.x = 3.84; ram.y = 10.48;
  ram.hp = 1e9; ram.maxHp = 1e9;
  ram.enemy!.progress = 3.52;
  ram.enemy!.offset = -0.56;
  const men = state.units.filter((u) => u.soldier?.squad === 'BI1').sort((a, b) => a.soldier!.slot - b.soldier!.slot);
  men.forEach((m, i) => { m.x = AT[i][0]; m.y = AT[i][1]; m.soldier!.targetUnit = ram.id; });
  drainEvents(state);
  return { state, ram, men };
}

/** Steps until the ram strikes the mine; the step it did, and the blows the men landed on it in the second before. */
function untilItStrikes(s: ReturnType<typeof scene>): { at: number; blows: number } {
  const blows: number[] = [];
  for (let t = 1; t <= 600; t += 1) {
    step(s.state, WORLD);
    for (const e of drainEvents(s.state)) if (e.type === 'unitStruck' && s.men.some((m) => m.id === e.unitId) && e.targetIds.includes(s.ram.id)) blows.push(t);
    // Nobody is pushed into a building or a rock.
    const frame = frameOf(s.state, WORLD);
    for (const m of s.men) expect(frame.solidAlly[cellIndex(WORLD.grid, Math.floor(m.x), Math.floor(m.y))], `step ${t}: a man at ${m.x}, ${m.y}`).toBe(0);
    if (s.ram.attacking && s.ram.enemy!.targetSpot === 'R1') return { at: t, blows: blows.filter((b) => b > t - 60).length };
  }
  return { at: -1, blows: 0 };
}

describe('a ram with men before it who strike it', () => {
  it('walks on as if they were not there, and strikes the mine in its usual time, give or take a fifth', () => {
    const alone = untilItStrikes(scene(false));
    expect(alone.at).toBeGreaterThan(0);
    const s = scene(true);
    step(s.state, WORLD);
    // The scene is the one that was found: all three strike the ram.
    for (const m of s.men) expect(m.attacking).toBe(true);
    const held = untilItStrikes(s);
    expect(held.at).toBeGreaterThan(0);
    expect(held.at).toBeGreaterThanOrEqual(alone.at * 0.8);
    expect(held.at).toBeLessThanOrEqual(alone.at * 1.2);
    // And the men went on striking it to the end.
    expect(held.blows).toBeGreaterThanOrEqual(2);
  });
});
