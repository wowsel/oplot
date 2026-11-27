/**
 * The run of the squads' roles (plan 14b): the owner's line with shieldbearers, with spearmen, with
 * one of each posted by the scouts' word and posted the wrong way round, and the family rows.
 *
 *   RUN=roles npm run balance                          the tuning block, 800 seeds
 *   RUN=roles SHARD=0/8 OUT=roles-before npm run balance, then MERGE=1
 *   RUN=roles COMPARE=roles-before npm run balance     paired with the rows kept under that name
 *   LAND=stonepass                                     the second land
 *
 * The page is printed and kept beside the games as report.md; nothing in docs/ is written.
 */
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ROLE_ROWS, gateOf, paired, pairedMeans, type GameRecord, type NightRecord } from '../src/balance';
import type { World } from '../src/sim';
import { compareWith, headLine, keyOf, runBlock } from './lib/run';

const LAND = process.env.LAND ?? 'greenford';

/** The nights on which six hounds or more come by a gate that has a mill or a mine on its side. */
function houndNights(world: World): number[] {
  const farmGates = new Set(world.land.spots.filter((s) => world.content.buildings[s.kind].economic).map((s) => gateOf(world, s)));
  const out: number[] = [];
  world.land.nights.forEach((waves, i) => {
    const hounds: Record<string, number> = {};
    for (const w of waves) for (const u of w.units) if (world.content.units[u.enemy].behaviour === 'hound') hounds[w.gateId] = (hounds[w.gateId] ?? 0) + u.count;
    if ([...farmGates].some((g) => (hounds[g] ?? 0) >= 6)) out.push(i + 1);
  });
  return out;
}

const pct = (x: number): string => (x * 100).toFixed(1);
const num = (x: number): string => x.toFixed(2);
/** A sum over the nights of a game that it reached, of those asked for. */
const over = (g: GameRecord, nights: readonly number[] | null, f: (n: NightRecord) => number): number =>
  g.nights.reduce((sum, n) => sum + (nights === null || nights.includes(n.night) ? f(n) : 0), 0);
const mean = (xs: readonly number[]): number => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
/** The share of the tenth nights lost among the games that reached one. */
function tenthLost(games: readonly GameRecord[]): number {
  const reached = games.filter((g) => g.nights.length >= 10);
  return reached.length === 0 ? 0 : reached.filter((g) => g.nights[9].result !== 'held').length / reached.length;
}

it(`plays the rows of the roles on ${LAND}`, () => {
  const result = runBlock({ name: LAND === 'greenford' ? 'roles' : `roles-${LAND}`, land: LAND, rows: ROLE_ROWS, block: 'tune' });
  if (!result) return;
  const hounds = houndNights(result.world);
  const rows = (id: string): GameRecord[] => result.games[keyOf(id)];
  const out = [`# Роли отрядов: ${LAND}`, '', headLine(result.header), '', `Ночи гончих (у ворот с хозяйством шесть гончих и больше): ${hounds.join(', ') || 'нет'}.`, ''];
  if (result.played > 0) out.push(`Сыграно ${result.played} партий за ${result.seconds.toFixed(0)} с.`, '');

  out.push('| Строка | Побед | Ночь 10 проиграна | Хозяйств потеряно, ночи гончих | Здоровья хозяйств потеряно, ночи гончих | Зданий потеряно за бой | Падений короля | Застрявших | Отказов | Зависших |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const s of ROLE_ROWS) {
    const games = rows(s.id);
    out.push(`| ${s.title} (\`${s.id}\`) | ${pct(games.filter((g) => g.won).length / games.length)}% | ${pct(tenthLost(games))}% | ${num(mean(games.map((g) => over(g, hounds, (n) => n.farmsLost ?? 0))))} | ${mean(games.map((g) => over(g, hounds, (n) => n.farmHpLost ?? 0))).toFixed(0)} | ${num(mean(games.map((g) => over(g, null, (n) => n.buildingsLost))))} | ${num(mean(games.map((g) => over(g, null, (n) => n.kingFell))))} | ${num(mean(games.map((g) => over(g, null, (n) => n.unstuck))))} | ${games.reduce((a, g) => a + g.refused.length, 0)} | ${games.reduce((a, g) => a + g.nights.filter((n) => n.result === 'hung').length, 0)} |`);
  }
  out.push('');

  const versus = (title: string, a: string, b: string, nights: readonly number[] | null, f: (n: NightRecord) => number, digits = 2): void => {
    const p = pairedMeans(rows(a).map((g) => over(g, nights, f)), rows(b).map((g) => over(g, nights, f)));
    out.push(`| ${title} | \`${a}\` − \`${b}\` | ${p.delta.toFixed(digits)} | ${p.se.toFixed(digits)} | ${p.se === 0 ? '—' : (p.delta / p.se).toFixed(1)} |`);
  };
  out.push('## Пары внутри прогона (одни зёрна)', '', '| Что | Пара | Разница средних | Ошибка | В ошибках |', '|---|---|---|---|---|');
  versus('Хозяйств потеряно, ночи гончих', 'ownermixed', 'ownerline', hounds, (n) => n.farmsLost ?? 0);
  versus('Здоровья хозяйств потеряно, ночи гончих', 'ownermixed', 'ownerline', hounds, (n) => n.farmHpLost ?? 0, 0);
  versus('Хозяйств потеряно, ночи гончих', 'ownermixed', 'ownermixed-swapped', hounds, (n) => n.farmsLost ?? 0);
  versus('Здоровья хозяйств потеряно, ночи гончих', 'ownermixed', 'ownermixed-swapped', hounds, (n) => n.farmHpLost ?? 0, 0);
  versus('Зданий потеряно, все ночи', 'ownerspears', 'ownermixed', null, (n) => n.buildingsLost);
  versus('Зданий потеряно, все ночи', 'ownerline', 'ownermixed', null, (n) => n.buildingsLost);
  for (const other of ['ownerline', 'ownerspears', 'ownermixed-swapped']) {
    const p = paired(rows('ownermixed').map((g) => g.won), rows(other).map((g) => g.won));
    out.push(`| Доля побед, пункты | \`ownermixed\` − \`${other}\` | ${pct(p.delta)} | ${pct(p.se)} | ${p.se === 0 ? '—' : (p.delta / p.se).toFixed(1)} |`);
  }
  out.push('');

  if (process.env.COMPARE) {
    const then = compareWith(process.env.COMPARE, result);
    out.push(`## Пары с «${process.env.COMPARE}» (коммит ${then.other.commit})`, '', '| Строка | Побед было | Побед стало | Разница | ± | Ночь 10 проиграна было | стало | Здоровья хозяйств, ночи гончих: было | стало |', '|---|---|---|---|---|---|---|---|---|');
    for (const [key, p] of Object.entries(then.rows)) {
      const was = then.games[key], now = result.games[key];
      const farm = (games: readonly GameRecord[]): string => mean(games.map((g) => over(g, hounds, (n) => n.farmHpLost ?? 0))).toFixed(0);
      out.push(`| \`${key.split('@')[0]}\` | ${pct(was.filter((g) => g.won).length / p.n)}% | ${pct(now.filter((g) => g.won).length / p.n)}% | ${pct(p.delta)} | ${pct(p.se)} | ${pct(tenthLost(was))}% | ${pct(tenthLost(now))}% | ${farm(was)} | ${farm(now)} |`);
    }
    // The frame of the plan: the mixed line after against the owner's line before.
    const before = then.games[keyOf('ownerline')];
    if (before) {
      const p = paired(rows('ownermixed').map((g) => g.won), before.map((g) => g.won));
      out.push('', `Рамка: \`ownermixed\` после против \`ownerline\` до — побед ${pct(rows('ownermixed').filter((g) => g.won).length / p.n)}% против ${pct(before.filter((g) => g.won).length / p.n)}% (разница ${pct(p.delta)} ± ${pct(p.se)}); ночь 10 проиграна ${pct(tenthLost(rows('ownermixed')))}% против ${pct(tenthLost(before))}%.`);
    }
    out.push('');
  }
  const page = out.join('\n');
  writeFileSync(`${result.dir}/report.md`, page);
  console.log(page);
  for (const [key, games] of Object.entries(result.games)) expect([key, games.reduce((a, g) => a + g.refused.length, 0)]).toEqual([key, 0]);
}, 7_200_000);
