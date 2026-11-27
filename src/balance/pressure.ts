/**
 * The table of pressure: what a player feels night by night — a wall broken, enemies in the yard, the
 * king down, a building lost — among the games a row won, with the owner's own games beside it. And
 * the row's shares with their standard errors.
 */
import type { OwnerNightRow } from './owner';
import type { GameRecord } from './play';
import type { Goal } from './report';
import { shareSe } from './stats';

export interface PressureNight {
  night: number;
  /** Games that got to this night, and the share of them that lost it, with its standard error. */
  reached: number;
  lost: number;
  lostSe: number;
  /** Mean share of the castle's health left: over the games that held the night, and over the games that won the battle. */
  castleHolders: number | null;
  castleWinners: number | null;
  /** Among the games that won the battle; null when none did. Shares of them, or means over them. */
  castleHit: number | null;
  wallFell: number | null;
  yardSec: number | null;
  kingFalls: number | null;
  buildingsLost: number | null;
  seconds: number | null;
  idle: number | null;
  /** The middle game of those that got to the night: enemies alive at once, and enemies in the yard at once. */
  peakMedian: number | null;
  yardPeakMedian: number | null;
}

export interface Pressure {
  key: string;
  games: number;
  won: number;
  wonSe: number;
  /** In how many games each night was the one lost; the largest share of all losses that fell on one night. */
  lostOn: number[];
  worstNightShare: number;
  /** Among the games won: the king's falls in a battle, and the share of the rams that came that were killed. */
  kingFalls: number | null;
  ramsKilled: number | null;
  /** The same share over all games. */
  ramsKilledAll: number | null;
  /** Mean share of the castle's health over nights 1–9 among the games won. */
  castleEarly: number | null;
  nights: PressureNight[];
}

const mean = (xs: readonly number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);
const median = (xs: readonly number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 === 1 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** The pressure a row's games show, night by night. */
export function pressureOf(key: string, games: readonly GameRecord[], nights: number): Pressure {
  const winners = games.filter((g) => g.won);
  const lostOn: number[] = Array(nights).fill(0);
  const rows: PressureNight[] = [];
  for (let n = 1; n <= nights; n += 1) {
    const reached = games.filter((g) => g.nights.length >= n).map((g) => g.nights[n - 1]);
    const held = reached.filter((x) => x.result === 'held');
    const lost = reached.filter((x) => x.result === 'lost').length;
    lostOn[n - 1] = lost;
    const won = winners.filter((g) => g.nights.length >= n).map((g) => g.nights[n - 1]);
    const share = lost / Math.max(1, reached.length);
    rows.push({
      night: n,
      reached: reached.length,
      lost: reached.length === 0 ? 0 : share,
      lostSe: shareSe(share, reached.length),
      castleHolders: mean(held.map((x) => x.castle)),
      castleWinners: mean(won.map((x) => x.castle)),
      castleHit: mean(won.map((x) => (x.castleLost >= 0.05 ? 1 : 0))),
      wallFell: mean(won.map((x) => (x.wallsFell > 0 ? 1 : 0))),
      yardSec: mean(won.map((x) => x.yard)),
      kingFalls: mean(won.map((x) => x.kingFell)),
      buildingsLost: mean(won.map((x) => x.buildingsLost)),
      seconds: mean(won.map((x) => x.seconds)),
      idle: mean(won.map((x) => x.idle)),
      peakMedian: median(reached.map((x) => x.peak)),
      yardPeakMedian: median(reached.map((x) => x.yardPeak)),
    });
  }
  const allLost = lostOn.reduce((a, b) => a + b, 0);
  const rams = (list: readonly GameRecord[]): number | null => {
    const came = list.reduce((sum, g) => sum + g.nights.reduce((a, x) => a + x.ramsCame, 0), 0);
    return came === 0 ? null : list.reduce((sum, g) => sum + g.nights.reduce((a, x) => a + x.ramsKilled, 0), 0) / came;
  };
  const won = games.length === 0 ? 0 : winners.length / games.length;
  return {
    key,
    games: games.length,
    won,
    wonSe: shareSe(won, games.length),
    lostOn,
    worstNightShare: allLost === 0 ? 0 : Math.max(...lostOn) / allLost,
    kingFalls: mean(winners.map((g) => g.nights.reduce((a, x) => a + x.kingFell, 0))),
    ramsKilled: rams(winners),
    ramsKilledAll: rams(games),
    castleEarly: mean(winners.flatMap((g) => g.nights.slice(0, nights - 1).map((x) => x.castle))),
    nights: rows,
  };
}

const pct = (x: number | null, digits = 0): string => (x === null ? '—' : `${(x * 100).toFixed(digits)}%`);
const num = (x: number | null, digits = 1): string => (x === null ? '—' : x.toFixed(digits));

/** One line a row: the share of wins with its error, the losses night by night, and what its winners look like. */
export function renderRows(rows: readonly Pressure[], titles: Readonly<Record<string, string>> = {}): string {
  const out = [
    '| Строка | Партий | Побед | ± | Поражения по ночам | Больше всего на одной ночи | Замок у победителей, ночи 1–9 | Падений короля у победителя | Убито таранов у победителей | Убито таранов во всех партиях |',
    '|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const r of rows) {
    const losses = r.lostOn.map((n, i) => (n > 0 ? `${i + 1}: ${n}` : '')).filter(Boolean).join(', ') || '—';
    out.push(`| ${titles[r.key] ?? r.key} | ${r.games} | ${pct(r.won, 1)} | ${(r.wonSe * 100).toFixed(1)} | ${losses} | ${pct(r.worstNightShare)} | ${pct(r.castleEarly)} | ${num(r.kingFalls)} | ${pct(r.ramsKilled)} | ${pct(r.ramsKilledAll)} |`);
  }
  return out.join('\n') + '\n';
}

/** The table of pressure of one row, night by night, with the owner's games in the last columns when there are any. */
export function renderPressure(title: string, p: Pressure, owner: readonly OwnerNightRow[] = []): string {
  const withOwner = owner.some((o) => o.games > 0);
  const head = ['Ночь', 'Дошли', 'Проиграли её, % дошедших', '±', 'Замок у удержавших', 'Замок у победителей', 'Замок потерял ≥ 5%, % победителей', 'Пала стена, % победителей', 'Враги во дворе, с', 'Врагов во дворе разом (медиана)', 'Падений короля', 'Потеряно зданий', 'Длина, с', 'Простой, с', 'Врагов разом (медиана)'];
  if (withOwner) head.push('Владелец: замок', 'Владелец: замок потерял ≥ 5%', 'Владелец: падений', 'Владелец: зданий', 'Владелец: стена', 'Владелец: двор');
  const out = [`## ${title}`, '', `| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`];
  for (const n of p.nights) {
    const cells = [
      String(n.night), String(n.reached), pct(n.reached === 0 ? null : n.lost, 1), (n.lostSe * 100).toFixed(1), pct(n.castleHolders), pct(n.castleWinners),
      pct(n.castleHit), pct(n.wallFell), num(n.yardSec), num(n.yardPeakMedian, 0), num(n.kingFalls, 2), num(n.buildingsLost, 2), num(n.seconds, 0), num(n.idle), num(n.peakMedian, 0),
    ];
    if (withOwner) {
      const o = owner[n.night - 1];
      cells.push(pct(o?.castle ?? null, 1), pct(o?.castleHit ?? null), num(o?.kingFalls ?? null, 1), num(o?.buildingsLost ?? null, 1), pct(o?.wallFell ?? null), pct(o?.yard ?? null));
    }
    out.push(`| ${cells.join(' | ')} |`);
  }
  return out.join('\n') + '\n';
}

/** The watch's thresholds: wide, for two hundred games on the tuning seeds. */
export const WATCH = { worstNightShare: 0.45, seventhLost: 0.2 };

/**
 * What the short run watches for (plan 20a): the reference bot's losses do not pile up on one night,
 * the seventh night does not take too many of those who reach it, the watchmen still lose where they
 * should, and nothing hangs and nothing is refused.
 */
export function watchOf(rows: readonly Pressure[], records: Readonly<Record<string, readonly GameRecord[]>>, loadout = 'base'): Goal[] {
  const goals: Goal[] = [];
  const row = (id: string): Pressure | undefined => rows.find((r) => r.key === `${id}@${loadout}`);
  const lostWithin = (p: Pressure, from: number, to: number): number => (p.games === 0 ? 0 : p.lostOn.slice(from - 1, to).reduce((a, b) => a + b, 0) / p.games);
  const losses = (p: Pressure): string => p.lostOn.map((n, i) => (n > 0 ? `ночь ${i + 1}: ${n}` : '')).filter(Boolean).join(', ') || 'поражений нет';
  const reckless = row('reckless');
  if (reckless) {
    goals.push({ goal: `Ни на одну ночь не приходится больше ${pct(WATCH.worstNightShare)} поражений опорного бота`, ok: reckless.worstNightShare <= WATCH.worstNightShare, actual: `${pct(reckless.worstNightShare)}; ${losses(reckless)}` });
    const seventh = reckless.nights[6];
    if (seventh) goals.push({ goal: `Седьмую ночь проигрывают не больше ${pct(WATCH.seventhLost)} дошедших`, ok: seventh.lost <= WATCH.seventhLost, actual: `${pct(seventh.lost, 1)} ± ${(seventh.lostSe * 100).toFixed(1)} из ${seventh.reached}` });
  }
  const passive = row('passive');
  if (passive) {
    goals.push({ goal: '«Пассивная» выигрывает первую ночь', ok: 1 - passive.nights[0].lost >= 0.95, actual: `удержали ${pct(1 - passive.nights[0].lost)}` });
    goals.push({ goal: '«Пассивная» проигрывает на второй или третьей ночи', ok: lostWithin(passive, 2, 3) >= 0.95, actual: losses(passive) });
  }
  const economy = row('economy');
  if (economy) goals.push({ goal: '«Только хозяйство» проигрывает не позже ночи 4', ok: lostWithin(economy, 1, 4) >= 0.95, actual: losses(economy) });
  const alone = row('alone');
  if (alone) goals.push({ goal: 'Король напролом без построек не удерживает вторую ночь', ok: lostWithin(alone, 1, 2) >= 0.9, actual: losses(alone) });
  for (const [key, games] of Object.entries(records)) {
    const hung = games.reduce((a, g) => a + g.nights.filter((n) => n.result === 'hung').length, 0);
    const refused = games.reduce((a, g) => a + g.refused.length, 0);
    goals.push({ goal: `Нет зависших ночей и отказов команд («${key}»)`, ok: hung === 0 && refused === 0, actual: `зависших ${hung}, отказов ${refused}` });
  }
  return goals;
}
