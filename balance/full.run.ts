/**
 * The balance run of the design (section 9.7): two hundred battles a strategy on one land, without a
 * browser — the ten strategies and the family behind the wall. Run with `npm run balance`;
 * `LAND=stonepass` picks the land (the first by default) and `GAMES=60` the number of battles (seeds
 * 1…GAMES, the head of the tuning block). The first land writes docs/balance/report.md, any other
 * docs/balance/report-<land>.md. SHARD, MERGE and DIRTY work as in every run (`balance/lib/run.ts`);
 * a run on a dirty tree is printed and written nowhere.
 * A land of the march is played by its own rows (`MARCH_ROWS` and the bot of the report) with the
 * loadout a battle is offered with, and judged by its own goals.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CONTENT, STR } from '../src/content';
import {
  HOLD_ROWS, LAND_GOALS, LIMITS, MARCH_ROWS, SENSIBLE, STRATEGIES, goalsOf, marchGoalsOf, onTodaysRules, ownerRows, playGame, pressureOf,
  renderPressure, renderReport, renderRows, statsOf, strategyOf, watchOf,
  type StrategyStats,
} from '../src/balance';
import { createWorld } from '../src/sim';
import { headLine, keyOf, readOwnerGames, runBlock } from './lib/run';

const LAND = process.env.LAND ?? 'greenford';
const FIRST = LAND === 'greenford';
const GAMES = Number(process.env.GAMES ?? 200);
const OUT = FIRST ? 'docs/balance/report' : `docs/balance/report-${LAND}`;
/** The rows whose pressure is shown night by night: the reference bot, beside the owner, and the second hand. */
const PRESSED = ['reckless', 'steady'];

const MARCH = CONTENT.lands[LAND]?.march === true;
/** On a land of the march the rows are its own, and they play with the loadout a battle is offered with. */
// The owner's row plays with his own loadout and is asked for by name: not in the report.
const ROWS = MARCH ? [...MARCH_ROWS, ...HOLD_ROWS.filter((s) => !s.id.startsWith('owner')), SENSIBLE] : STRATEGIES;
const DEFAULT = { perks: [...(CONTENT.economy.defaultLoadout?.perks ?? [])], mutations: [] };

it.runIf(MARCH)(`plays ${GAMES} battles a row on ${LAND}, a land of the march, and writes the report`, () => {
  const result = runBlock({ name: `full-${LAND}`, land: LAND, rows: ROWS, block: `1:${GAMES}`, limits: process.env.LOADOUT ? LIMITS : { ...LIMITS, loadout: DEFAULT } });
  if (!result) return;
  const nights = CONTENT.economy.nights;
  const titles = Object.fromEntries(ROWS.map((s) => [s.id, s.title]));
  const stats = ROWS.map((s) => statsOf(s.id, result.games[keyOf(s.id)], nights));
  const pages = [
    renderReport(`Прогон баланса: «${STR[`land.${LAND}`]}», ${GAMES} партий на строку`, stats, titles, marchGoalsOf(stats, LIMITS)),
    ['## На чём сыграно', '', headLine(result.header), '', `Набор: ${process.env.LOADOUT ?? DEFAULT.perks.join(', ')}.`, ''].join('\n'),
  ];
  const page = pages.join('\n');
  if (!result.header.dirty) {
    mkdirSync('docs/balance', { recursive: true });
    writeFileSync(`${OUT}.md`, page);
    writeFileSync(`${OUT}.json`, JSON.stringify(stats, null, 2) + '\n');
  }
  console.log(page);
  for (const s of stats) expect([s.strategy, s.hung, s.refused, s.unstuck]).toEqual([s.strategy, 0, 0, 0]);
}, 3_600_000);

it.skipIf(MARCH)(`plays ${GAMES} battles a strategy on ${LAND} and writes the report`, () => {
  const goalsFor = LAND_GOALS[LAND];
  expect(goalsFor, `goals for ${LAND}`).toBeDefined();
  const result = runBlock({ name: FIRST ? 'full' : `full-${LAND}`, land: LAND, rows: STRATEGIES, block: `1:${GAMES}` });
  if (!result) return;
  const nights = CONTENT.economy.nights;
  const titles = Object.fromEntries(STRATEGIES.map((s) => [s.id, s.title]));
  const byKey = Object.fromEntries(STRATEGIES.map((s) => [keyOf(s.id), s.title]));
  const stats = STRATEGIES.map((s) => statsOf(s.id, result.games[keyOf(s.id)], nights));
  const pressure = STRATEGIES.map((s) => pressureOf(keyOf(s.id), result.games[keyOf(s.id)], nights));
  const owner = ownerRows(onTodaysRules(readOwnerGames().filter((g) => g.land === LAND)), nights);
  const watch = watchOf(pressure, result.games);
  const pages = [
    renderReport(`Прогон баланса: «${STR[`land.${LAND}`]}», ${GAMES} партий на стратегию`, stats, titles, goalsOf(stats, goalsFor)),
    ['## На чём сыграно', '', headLine(result.header), ''].join('\n'),
    ['## Сторож (план 20а)', '', '| Цель | Выполнена | Что получилось |', '|---|---|---|', ...watch.map((g) => `| ${g.goal} | ${g.ok ? 'да' : '**нет**'} | ${g.actual} |`), ''].join('\n'),
    ['## Строки с ошибками долей', '', renderRows(pressure, byKey)].join('\n'),
    ...PRESSED.map((id, i) => renderPressure(`Давление: ${titles[id]}`, pressure.find((p) => p.key === keyOf(id))!, i === 0 ? owner : [])),
  ];
  const page = pages.join('\n');
  if (!result.header.dirty) {
    mkdirSync('docs/balance', { recursive: true });
    writeFileSync(`${OUT}.md`, page);
    writeFileSync(`${OUT}.json`, JSON.stringify(stats, null, 2) + '\n');
  }
  console.log(page);
  for (const s of stats) expect([s.strategy, s.hung, s.refused]).toEqual([s.strategy, 0, 0]);
}, 3_600_000);
