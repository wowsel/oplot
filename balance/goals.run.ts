/**
 * The watch (plan 20a): two hundred battles a row on the tuning seeds, on the first land and the
 * normal level, with wide thresholds. It is not the acceptance — that is read once on a fresh block
 * by `anchor.run.ts` — it only says when a change has broken the shape of the game: the reference
 * bot's losses piled on one night, the seventh night taking too many of those who reach it, a
 * watchman that no longer loses where it should, a hung night or a refused command.
 * `LAND=stonepass` picks the land (the first by default); SHARD and MERGE work as in every run.
 */
import { expect, it } from 'vitest';
import { STRATEGIES, pressureOf, watchOf } from '../src/balance';
import { keyOf, runBlock } from './lib/run';

const LAND = process.env.LAND ?? 'greenford';
const ROWS = ['reckless', 'steady', 'passive', 'economy', 'alone'].map((id) => STRATEGIES.find((s) => s.id === id)!);

it(`keeps the shape of the game on ${LAND}`, () => {
  const result = runBlock({ name: 'goals', land: LAND, rows: ROWS, block: '1:200' });
  if (!result) return;
  const nights = result.world.land.nights.length;
  const goals = watchOf(ROWS.map((s) => pressureOf(keyOf(s.id), result.games[keyOf(s.id)], nights)), result.games);
  console.log(goals.map((g) => `${g.ok ? 'да ' : 'НЕТ'} ${g.goal}: ${g.actual}`).join('\n'));
  expect(goals.filter((g) => !g.ok).map((g) => `${g.goal}: ${g.actual}`)).toEqual([]);
}, 3_600_000);
