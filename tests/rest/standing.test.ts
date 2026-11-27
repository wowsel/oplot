/**
 * Soldiers stand. The owner, 2026-10-07: «Если воин не может встать на свою клетку потому что там
 * занято — пусть встанет на соседнюю и стоит. А то как эпилептики после ночи половина отрядов туда-сюда
 * прыгают.» Measured with the counter of the restless (src/balance/restless.ts): cells walked after
 * arriving and the times a soldier turned back on his own last move, with no enemy near and no new order.
 *
 * What each scene gave before the fix is written by it (REST_PRINT=1 prints the numbers).
 */
import { describe, expect, it } from 'vitest';
import { restSum, watchRest } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { KING_ID, applyCommand, createGame, createWorld, dist, soldiersOf, spawnEnemy, step, type Command, type GameState, type UnitState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const ORDER = { perks: ['banner', 'unbreakable', 'loan', 'order'], mutations: [] };
const tell = (s: GameState, cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };

function day(built: Record<string, string>): GameState {
  const s = createGame(WORLD, { seed: 3, loadout: ORDER });
  s.gold = 9999;
  for (const [spotId, variantId] of Object.entries(built)) tell(s, { type: 'build', spotId, variantId });
  // The king out of everybody's way, in the south-east corner of the yard.
  const king = s.units.find((u) => u.id === KING_ID)!;
  king.x = 20.5; king.y = 14.5;
  return s;
}
interface Seen { reversals: number; lateReversals: number; walkedArrived: number; lateMoves: number; overlaps: number; soldiers: number }
/** Runs `sec` seconds and reads the restless; `lateMoves` are the cells all soldiers walked in the last third of it. */
function watch(s: GameState, sec: number, name: string): Seen {
  const w = watchRest(WORLD), second = watchRest(WORLD);
  const steps = Math.round(sec * 30);
  let late = 0;
  for (let i = 0; i < steps; i += 1) {
    const before = i >= (steps * 2) / 3 ? s.units.map((u) => [u.id, u.x, u.y] as const) : null;
    step(s, WORLD);
    w.step(s);
    if (i >= steps / 3) second.step(s);
    if (before) for (const [id, x, y] of before) { const u = s.units.find((o) => o.id === id); if (u?.soldier) late += Math.hypot(u.x - x, u.y - y); }
  }
  const sum = restSum(w.rows());
  const men = s.units.filter((u) => u.side === 'ally' && u.hp > 0);
  let overlaps = 0;
  for (let i = 0; i < men.length; i += 1) for (let j = i + 1; j < men.length; j += 1) {
    if (dist(men[i], men[j]) < CONTENT.units[men[i].kind].radius + CONTENT.units[men[j].kind].radius - 0.05) overlaps += 1;
  }
  const seen = { reversals: sum.reversals, lateReversals: restSum(second.rows()).reversals, walkedArrived: sum.walkedArrived, lateMoves: late, overlaps, soldiers: sum.soldiers };
  if (process.env.REST_PRINT) console.log(`REST ${name}: ${sum.soldiers} soldiers, reversals ${seen.reversals} (${seen.lateReversals} after the first third), walked after arriving ${seen.walkedArrived.toFixed(1)}, in the last third ${late.toFixed(2)}, overlapping pairs ${overlaps}`);
  return seen;
}
/**
 * They stand: a few turns each while they find their places and none after, a cell or so of walking
 * each after arriving, nothing at all at the end, nobody inside another.
 */
function expectStill(seen: Seen): void {
  expect(seen.reversals).toBeLessThanOrEqual(seen.soldiers * 4);
  expect(seen.lateReversals).toBe(0);
  expect(seen.walkedArrived).toBeLessThanOrEqual(seen.soldiers * 1.5);
  expect(seen.lateMoves).toBeLessThan(0.01);
  expect(seen.overlaps).toBe(0);
}

describe('soldiers with nobody to fight stand', () => {
  // Before: no twitching, but three pairs stood inside each other for good, pushing breast to breast.
  it('two squads posted on one point: seven men for four places', () => {
    const s = day({ BI1: 'spearmen', BI2: 'shieldbearers' });
    tell(s, { type: 'squadHold', squads: ['BI1'], x: 15.5, y: 12.5 });
    tell(s, { type: 'squadHold', squads: ['BI2'], x: 15.5, y: 12.5 });
    expectStill(watch(s, 30, 'two squads on one point'));
  });

  // Before: 1402 reversals in 30 s (1076 after the first ten), 263 cells walked after arriving, six pairs inside each other.
  it('bowmen posted where the spearmen stand: the shooters, who give way to blades, stand beside them', () => {
    const s = day({ BI1: 'spearmen', BA1: 'bowmen' });
    tell(s, { type: 'squadHold', squads: ['BI1'], x: 15.5, y: 12.5 });
    tell(s, { type: 'squadHold', squads: ['BA1'], x: 15.7, y: 12.6 });
    expectStill(watch(s, 30, 'bowmen on the spearmen'));
  });

  // Before: 3 reversals; the scene did not twitch — it is kept for the places that are shared.
  it('a squad posted against the rock: its four places are two', () => {
    const s = day({ BI1: 'spearmen' });
    // The ridge is column 10: the two western places of the post are in it, and two men share each of the others.
    tell(s, { type: 'squadHold', squads: ['BI1'], x: 11.3, y: 6.5 });
    expectStill(watch(s, 30, 'a squad against the rock'));
  });

  // Before: 1148 reversals in 40 s (798 after the first third), 74 cells walked after arriving, 17 pairs inside each other.
  it('eight squads of the order posted close together at a gate', () => {
    const s = day({ BI1: 'berserkers', BI2: 'spearmen', BA1: 'crossbowmen', BA2: 'bowmen', T1: 'mages', T2: 'clerics', T3: 'mages', T4: 'clerics' });
    const posts: [string, number, number][] = [
      ['BI1', 8.2, 9.4], ['BI2', 8.2, 10.4], ['BA1', 9.2, 9.0], ['BA2', 9.2, 10.8], ['T1', 9.0, 9.9], ['T2', 9.6, 9.9], ['T3', 8.8, 9.4], ['T4', 8.8, 10.5],
    ];
    for (const [id, x, y] of posts) tell(s, { type: 'squadHold', squads: [id], x, y });
    expectStill(watch(s, 40, 'eight squads at a gate'));
  });

  // Before: no twitching; one man stood inside the king.
  it('the king stands on a man\'s place: the man stands beside him', () => {
    const s = day({ BI1: 'spearmen' });
    tell(s, { type: 'squadHold', squads: ['BI1'], x: 15.5, y: 12.5 });
    const king = s.units.find((u) => u.id === KING_ID)!;
    king.x = 15.15; king.y = 12.15;
    const seen = watch(s, 20, 'the king on a place');
    expectStill(seen);
    expect([king.x, king.y]).toEqual([15.15, 12.15]);
  });

  it('the place is his again when whoever stood in it is gone, by the morning at the latest', () => {
    const s = day({ BI1: 'spearmen', BI2: 'shieldbearers' });
    tell(s, { type: 'squadHold', squads: ['BI1', 'BI2'], x: 15.5, y: 12.5 });
    watch(s, 20, 'two squads, before one leaves');
    tell(s, { type: 'squadHome', squads: ['BI2'] });
    for (let i = 0; i < 300; i += 1) step(s, WORLD);
    // A new night's muster clears the rest: every spearman walks to his own place, now free.
    tell(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    for (let i = 0; i < 300; i += 1) step(s, WORLD);
    const at = soldiersOf(s, 'BI1').map((u) => [Number(u.x.toFixed(2)), Number(u.y.toFixed(2))]);
    expect(at).toEqual([[15.15, 12.15], [15.85, 12.15], [15.15, 12.85], [15.85, 12.85]]);
  });
});

describe('a ram among those who stand', () => {
  // Before: the same — the scene keeps what worked.
  it('the clerics step aside for it and settle once', () => {
    const s = day({ T2: 'clerics', BI1: 'spearmen' });
    tell(s, { type: 'squadHold', squads: ['T2'], x: 8.5, y: 9.5 });
    tell(s, { type: 'squadHold', squads: ['BI1'], x: 16.5, y: 13.5 });
    for (let i = 0; i < 600; i += 1) step(s, WORLD);
    tell(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    const ram: UnitState = spawnEnemy(s, WORLD, 'ram', 'west');
    Object.assign(ram, { hp: 100000, maxHp: 100000 });
    const w = watchRest(WORLD);
    let moved = 0;
    const clerics = soldiersOf(s, 'T2');
    for (let i = 0; i < 30 * 30 && s.phase === 'night'; i += 1) {
      const before = clerics.map((u) => [u.x, u.y]);
      step(s, WORLD);
      w.step(s);
      if (i >= 25 * 30) clerics.forEach((u, k) => { moved += Math.hypot(u.x - before[k][0], u.y - before[k][1]); });
    }
    // The ram went through where they stood.
    expect(ram.x).toBeGreaterThan(9.5);
    const rows = w.rows().filter((r) => r.squad === 'T2');
    if (process.env.REST_PRINT) console.log(`REST the ram: reversals ${rows.map((r) => r.reversals).join('+')}, at the end ${moved.toFixed(2)}`);
    for (const r of rows) expect(r.reversals).toBeLessThanOrEqual(3);
    expect(moved).toBeLessThan(0.01);
    for (const c of clerics) expect(dist(c, ram)).toBeGreaterThan(0.5);
  });
});
