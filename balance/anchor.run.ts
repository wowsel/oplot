/**
 * The reference rows on a named block of seeds (plan 20a): the careless player's family, the family
 * behind the wall, and the two ends of the dilemma, all with no loadout. Candidates for the waves
 * come through NIGHTS; acceptance takes a fresh block (`BLOCK=accept-1`) and is written into
 * docs/balance/seeds.md.
 *
 *   RUN=anchor npm run balance                         the tuning block, 800 seeds
 *   RUN=anchor SHARD=0/7 OUT=before npm run balance    one part of seven, kept in balance/.out/before
 *   RUN=anchor MERGE=1 OUT=before npm run balance      the parts put together and reported
 *   RUN=anchor COMPARE=before npm run balance          paired with the rows kept under that name
 *   ROWS=reckless,steady                               other rows than the four
 *   ROWS=sensible+bakery+deepmine LOADOUT=farming      a row with probes laid over it (src/balance/probes.ts)
 *
 * The page is printed and kept beside the games as report.md; nothing in docs/ is written.
 */
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { onTodaysRules, ownerRows, pressureOf, renderPressure, renderRows, strategyOf } from '../src/balance';
import { compareWith, headLine, keyOf, readOwnerGames, runBlock } from './lib/run';

const LAND = process.env.LAND ?? 'greenford';
const ROWS = (process.env.ROWS ?? 'reckless,steady,greedy,safe').split(',').map((id) => strategyOf(id));

it(`plays the reference rows on ${LAND}`, () => {
  const result = runBlock({ name: 'anchor', land: LAND, rows: ROWS, block: 'tune' });
  if (!result) return;
  const nights = result.world.land.nights.length;
  const titles = Object.fromEntries(ROWS.map((s) => [keyOf(s.id), s.title]));
  const rows = ROWS.map((s) => pressureOf(keyOf(s.id), result.games[keyOf(s.id)], nights));
  const owner = ownerRows(onTodaysRules(readOwnerGames().filter((g) => g.land === LAND)), nights);
  const out = [`# Опорные строки: ${LAND}`, '', headLine(result.header), ''];
  if (result.played > 0) out.push(`Сыграно ${result.played} партий за ${result.seconds.toFixed(0)} с: ${(result.seconds / result.played).toFixed(2)} с на партию.`, '');
  out.push(renderRows(rows, titles));
  if (process.env.COMPARE) {
    const then = compareWith(process.env.COMPARE, result);
    out.push(`## Пары с «${process.env.COMPARE}» (коммит ${then.other.commit}, ночи ${then.other.nights})`, '', '| Строка | Побед было | Побед стало | Разница | ± | Только теперь | Только тогда |', '|---|---|---|---|---|---|---|');
    for (const [key, p] of Object.entries(then.rows)) {
      const was = then.games[key].filter((g) => g.won).length / p.n, now = result.games[key].filter((g) => g.won).length / p.n;
      out.push(`| ${titles[key] ?? key} | ${(was * 100).toFixed(1)}% | ${(now * 100).toFixed(1)}% | ${(p.delta * 100).toFixed(1)} | ${(p.se * 100).toFixed(1)} | ${p.n10} | ${p.n01} |`);
    }
    out.push('');
  }
  for (const [i, p] of rows.entries()) out.push(renderPressure(`Давление: ${ROWS[i].title}`, p, i === 0 ? owner : []));
  const page = out.join('\n');
  writeFileSync(`${result.dir}/report.md`, page);
  console.log(page);
  for (const [key, games] of Object.entries(result.games)) {
    expect([key, games.reduce((a, g) => a + g.refused.length, 0), games.reduce((a, g) => a + g.nights.filter((n) => n.result === 'hung').length, 0)]).toEqual([key, 0, 0]);
  }
}, 7_200_000);
