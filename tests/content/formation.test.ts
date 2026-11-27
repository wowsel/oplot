/**
 * The player's own units and each other, on the real first land: blades get past their own shooters
 * to the enemy, and squads sent to one point stand in rows across the road, blades in front.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, soldiersOf, step, type Command, type GameState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
/** The barracks east of the castle, one on each side of the road, and the infantry west of it. */
const KNIGHTS = 'BI2', BOWS = 'BA1', SPEARS = 'BI1';

function tell(s: GameState, cmd: Command): void {
  expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true });
}
const steps = (s: GameState, n: number): void => { for (let i = 0; i < n && s.phase === 'night' || i < n && s.phase === 'day'; i += 1) step(s, WORLD); };

/** The second day, whose night comes through the east gate alone: shieldbearers and crossbowmen built. */
function day(extra: readonly [string, string][] = []): GameState {
  const s = createGame(WORLD, { seed: 11 });
  s.gold = 1000;
  s.day = 2;
  tell(s, { type: 'build', spotId: KNIGHTS, variantId: 'shieldbearers' });
  tell(s, { type: 'build', spotId: BOWS, variantId: 'crossbowmen' });
  for (const [spotId, variantId] of extra) tell(s, { type: 'build', spotId, variantId });
  step(s, WORLD);
  return s;
}

/**
 * The crossbowmen stand at a point and shoot; once they do, the shieldbearers, who stand behind
 * them, are sent to a point past them, towards the enemy.
 */
function sentPast(bowsAt: number, knightsFrom: number, knightsTo: number): GameState {
  const s = day();
  tell(s, { type: 'squadHold', squads: [BOWS], x: bowsAt, y: 9.5 });
  tell(s, { type: 'squadHold', squads: [KNIGHTS], x: knightsFrom, y: 9.5 });
  steps(s, 30 * 12);
  tell(s, { type: 'startNight' });
  for (let i = 0; i < 30 * 60 && !soldiersOf(s, BOWS).some((u) => u.attacking); i += 1) step(s, WORLD);
  expect(soldiersOf(s, BOWS).some((u) => u.attacking)).toBe(true);
  for (const k of soldiersOf(s, KNIGHTS)) expect(k.x).toBeLessThan(Math.min(...soldiersOf(s, BOWS).map((u) => u.x)));
  tell(s, { type: 'squadHold', squads: [KNIGHTS], x: knightsTo, y: 9.5 });
  return s;
}

/** Every shieldbearer stands further east — nearer to the gate the enemy comes by — than every crossbowman. */
function bladesInFront(s: GameState): void {
  const knights = soldiersOf(s, KNIGHTS), bows = soldiersOf(s, BOWS);
  expect(knights.length).toBeGreaterThan(0);
  expect(bows.length).toBeGreaterThan(0);
  const front = Math.max(...bows.map((u) => u.x));
  for (const k of knights) expect(k.x, `shieldbearer ${k.id}`).toBeGreaterThan(front);
}

describe('blades and their own shooters', () => {
  it('on the east road by the mine: sent past crossbowmen who shoot, the shieldbearers are all in front of them within ten seconds, and fight', () => {
    // What the owner saw on his fourth night: the crossbowmen were a wall, and the shieldbearers stood behind it for good.
    const s = sentPast(24.5, 22.5, 27.5);
    let fought = false;
    for (let i = 0; i < 30 * 10; i += 1) { step(s, WORLD); fought ||= soldiersOf(s, KNIGHTS).some((u) => u.attacking); }
    bladesInFront(s);
    expect(fought).toBe(true);
  });

  it('in the passage between the two barracks, one cell wide: the same', () => {
    const s = sentPast(19.5, 17.5, 23.5);
    // The post is the one open cell between the barracks at (19, 8) and (19, 10).
    expect(s.squads[BOWS].post).toEqual({ x: 19.5, y: 9.5 });
    steps(s, 30 * 10);
    bladesInFront(s);
  });

  it('nobody is carried off: the crossbowmen are still by their places when the shieldbearers have gone through', () => {
    const s = sentPast(24.5, 22.5, 27.5);
    steps(s, 30 * 10);
    for (const b of soldiersOf(s, BOWS)) expect(Math.hypot(b.x - 24.5, b.y - 9.5)).toBeLessThan(1.2);
  });

  it('play the same way twice', () => {
    const run = (): GameState => { const s = sentPast(24.5, 22.5, 27.5); steps(s, 30 * 10); return s; };
    expect(run()).toEqual(run());
  });
});

describe('squads sent to one point', () => {
  const post = (s: GameState, id: string) => s.squads[id].post;

  it('stand in rows across the road, facing the gate: the blades at the point, the shooters a row behind', () => {
    for (const order of [[BOWS, KNIGHTS], [KNIGHTS, BOWS]]) {
      const s = day();
      tell(s, { type: 'squadHold', squads: order, x: 26.5, y: 9.5 });
      expect(post(s, KNIGHTS)).toEqual({ x: 26.5, y: 9.5 });
      // The east gate is to the east: behind is to the west.
      expect(post(s, BOWS).x).toBeCloseTo(26.5 - 1.6, 9);
      expect(post(s, BOWS).y).toBeCloseTo(9.5, 9);
    }
  });

  it('put two squads of blades side by side across the road, never one behind the other', () => {
    const s = day([[SPEARS, 'spearmen']]);
    tell(s, { type: 'squadHold', squads: [BOWS, KNIGHTS, SPEARS], x: 26.5, y: 9.5 });
    expect(post(s, KNIGHTS)).toEqual({ x: 26.5, y: 9.5 });
    expect(post(s, SPEARS).x).toBeCloseTo(26.5, 9);
    expect(Math.abs(post(s, SPEARS).y - 9.5)).toBeCloseTo(1.6, 9);
    expect(post(s, BOWS).x).toBeCloseTo(26.5 - 1.6, 9);
  });

  it('turn with the road: on the north road the shooters stand south of the blades', () => {
    const s = day();
    tell(s, { type: 'squadHold', squads: [BOWS, KNIGHTS], x: 15.5, y: 2.5 });
    expect(post(s, KNIGHTS)).toEqual({ x: 15.5, y: 2.5 });
    expect(post(s, BOWS).x).toBeCloseTo(15.5, 9);
    expect(post(s, BOWS).y).toBeCloseTo(2.5 + 1.6, 9);
  });

  it('leave a squad sent alone, and shooters sent without blades, at the point itself', () => {
    const s = day();
    tell(s, { type: 'squadHold', squads: [BOWS], x: 26.5, y: 9.5 });
    expect(post(s, BOWS)).toEqual({ x: 26.5, y: 9.5 });
    tell(s, { type: 'squadHold', squads: [KNIGHTS], x: 24.5, y: 9.5 });
    expect(post(s, KNIGHTS)).toEqual({ x: 24.5, y: 9.5 });
  });
});
