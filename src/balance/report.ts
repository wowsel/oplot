/** Gathers the records of many games into the numbers the design asks of a balance run. */
import { freeNight, type GameRecord } from './play';

export interface NightStats {
  night: number;
  /** Games that got to this night. */
  played: number;
  /** Share of those that held it. */
  held: number;
  /** Mean share of the castle's health left, over the games that held it; null when none did. */
  castle: number | null;
  /** Mean length in seconds, over the games that held it; null when none did. */
  seconds: number | null;
  /** Mean of all the gold earned by the end of this night's morning, over the games that held it; null when none did. */
  earned: number | null;
  /** The longest pause without a living enemy while more were to come, over the games that got to this night; 0 when none did. */
  gap: number;
  /** The most enemies alive at once, over the games that got to this night; 0 when none did. */
  peak: number;
  /** Mean time with no living enemy on the field while more were to come, in seconds, over the games that got to this night; 0 when none did. */
  idle: number;
}

export interface StrategyStats {
  /** What tells this row from every other: `strategy@loadout`. Two rows may be of one strategy. */
  key: string;
  strategy: string;
  games: number;
  /** Share of games won. */
  won: number;
  /** Mean number of nights survived. */
  survived: number;
  /** In how many games each night was the one the battle was lost on; index 0 is night 1. */
  lostOn: number[];
  /** Mean gold earned over a battle, over the games won; null when none was. */
  earnedByWinners: number | null;
  /** Mean score of a battle, over the games won; null when none was. */
  scoreOfWinners: number | null;
  /** Mean number of the king's falls in a battle, over the games won; null when none was. */
  fallsOfWinners: number | null;
  /** Mean number of nights of a battle that cost nothing (`freeNight`), over all games. */
  freeNights: number;
  /** Mean share of the castle's health left after the last night, over the games won; null when none was. */
  castleOfWinners: number | null;
  /** Mean share of the land's building levels a winner owns at the end; null when nobody won. */
  boughtByWinners: number | null;
  /** The largest such share among the winners; null when nobody won. */
  mostBought: number | null;
  /** Mean share of a winner's gold left unspent at the end; null when nobody won. */
  unspentByWinners: number | null;
  /** Days, from the second on, on which the strategy wanted nothing more, over all games. */
  idleDays: number;
  /** Mean number of the night a lost battle was lost on; null when none was lost. */
  lossNight: number | null;
  nights: NightStats[];
  /** Nights that did not end in the time allowed. */
  hung: number;
  /** Enemies the remedy for the stuck rescued, over all games. */
  unstuck: number;
  /** Commands the simulation refused, over all games. */
  refused: number;
  longestNight: number;
}

const mean = (xs: readonly number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);

export function statsOf(strategy: string, games: readonly GameRecord[], nights: number, loadout = 'base'): StrategyStats {
  const perNight: NightStats[] = [];
  const lostOn: number[] = Array(nights).fill(0);
  for (let n = 1; n <= nights; n += 1) {
    const reached = games.filter((g) => g.nights.length >= n);
    const held = reached.filter((g) => g.nights[n - 1].result === 'held');
    perNight.push({
      night: n,
      played: reached.length,
      held: reached.length === 0 ? 0 : held.length / reached.length,
      castle: mean(held.map((g) => g.nights[n - 1].castle)),
      seconds: mean(held.map((g) => g.nights[n - 1].seconds)),
      earned: mean(held.map((g) => g.nights.slice(0, n).reduce((sum, x) => sum + x.income, 0))),
      gap: reached.reduce((most, g) => Math.max(most, g.nights[n - 1].gap), 0),
      peak: reached.reduce((most, g) => Math.max(most, g.nights[n - 1].peak), 0),
      idle: mean(reached.map((g) => g.nights[n - 1].idle)) ?? 0,
    });
    lostOn[n - 1] = reached.filter((g) => g.nights[n - 1].result === 'lost').length;
  }
  const all = games.flatMap((g) => g.nights);
  return {
    key: `${strategy}@${loadout}`,
    strategy,
    games: games.length,
    won: games.length === 0 ? 0 : games.filter((g) => g.won).length / games.length,
    survived: mean(games.map((g) => g.survived)) ?? 0,
    lostOn,
    earnedByWinners: mean(games.filter((g) => g.won).map((g) => g.earned)),
    scoreOfWinners: mean(games.filter((g) => g.won).map((g) => g.score)),
    fallsOfWinners: mean(games.filter((g) => g.won).map((g) => g.nights.reduce((sum, n) => sum + n.kingFell, 0))),
    freeNights: mean(games.map((g) => g.nights.filter(freeNight).length)) ?? 0,
    castleOfWinners: mean(games.filter((g) => g.won && g.nights.length > 0).map((g) => g.nights[g.nights.length - 1].castle)),
    boughtByWinners: mean(games.filter((g) => g.won).map((g) => g.bought)),
    mostBought: games.some((g) => g.won) ? Math.max(...games.filter((g) => g.won).map((g) => g.bought)) : null,
    unspentByWinners: mean(games.filter((g) => g.won).map((g) => g.unspent)),
    idleDays: games.reduce((sum, g) => sum + g.idleDays, 0),
    lossNight: mean(games.filter((g) => !g.won && g.nights.length > 0).map((g) => g.nights.length)),
    nights: perNight,
    hung: all.filter((n) => n.result === 'hung').length,
    unstuck: all.reduce((sum, n) => sum + n.unstuck, 0),
    refused: games.reduce((sum, g) => sum + g.refused.length, 0),
    longestNight: all.reduce((most, n) => Math.max(most, n.seconds), 0),
  };
}

const pct = (x: number): string => `${Math.round(x * 100)}%`;
const num = (x: number | null, digits = 0): string => (x === null ? '—' : x.toFixed(digits));

/** The report as a page of Markdown: one table of the strategies, then one table of nights per strategy. */
export function renderReport(title: string, stats: readonly StrategyStats[], titles: Readonly<Record<string, string>>, goals: readonly Goal[]): string {
  const out: string[] = [`# ${title}`, ''];
  out.push('| Стратегия | Партий | Побед | Ночей пережито | Средняя ночь поражения | Золота у победителей | Куплено улучшений у победителей | Не потрачено | Очков у победителей | Падений короля у победителей | Зависших ночей | Спасено застрявших | Отказов команд | Самая длинная ночь, с |');
  out.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const s of stats) {
    out.push(`| ${titles[s.strategy] ?? s.strategy} | ${s.games} | ${pct(s.won)} | ${s.survived.toFixed(2)} | ${num(s.lossNight, 1)} | ${num(s.earnedByWinners)} | ${s.boughtByWinners === null ? '—' : pct(s.boughtByWinners)} | ${s.unspentByWinners === null ? '—' : pct(s.unspentByWinners)} | ${num(s.scoreOfWinners)} | ${num(s.fallsOfWinners, 1)} | ${s.hung} | ${s.unstuck} | ${s.refused} | ${s.longestNight.toFixed(0)} |`);
  }
  out.push('', '## Цели баланса', '', '| Цель | Выполнена | Что получилось |', '|---|---|---|');
  for (const g of goals) out.push(`| ${g.goal} | ${g.ok ? 'да' : '**нет**'} | ${g.actual} |`);
  for (const s of stats) {
    out.push('', `## ${titles[s.strategy] ?? s.strategy}`, '', '| Ночь | Дошли | Удержали | Проиграли на ней | Замок, % | Длина, с | Золота заработано | Пауза без врагов, с | Врагов разом | Простой за ночь, с |', '|---|---|---|---|---|---|---|---|---|---|');
    for (const n of s.nights) {
      out.push(`| ${n.night} | ${n.played} | ${n.played === 0 ? '—' : pct(n.held)} | ${s.lostOn[n.night - 1]} | ${n.castle === null ? '—' : Math.round(n.castle * 100)} | ${num(n.seconds)} | ${num(n.earned)} | ${n.gap.toFixed(0)} | ${n.peak} | ${n.idle.toFixed(1)} |`);
    }
  }
  return out.join('\n') + '\n';
}

/** One goal of the design's balance, and whether a run meets it. */
export interface Goal {
  goal: string;
  ok: boolean;
  actual: string;
}

/**
 * What the goals ask of a land (plan 13): the ranges may differ from land to land, the goals do not.
 * The player the game is tuned for is `reckless` — the balanced buying with a careless player's king.
 * `greedy` and `safe` are the two ends of the dilemma, with the same king.
 */
export interface LandGoals {
  /** Share of games the reckless strategy wins on the normal level. */
  recklessWon: readonly [number, number];
  /** No night holds a larger share of its losses than this. */
  spread: number;
  /** Length of the first night of the reckless strategy, in seconds. */
  firstNightSec: readonly [number, number];
  /** Mean length of its nights 2–10, in seconds. */
  nightSec: readonly [number, number];
  /** No pause without a living enemy, while more are to come, is longer than this many seconds: the breather between two surges. */
  maxGapSec: number;
  /**
   * Not a goal any more (plan 20a): it was measured on the worst of two hundred games and written for
   * the old pauses between the surges. The report gives the middle game's number instead.
   */
  earlyPeak: number;
  /** Mean score of a battle the reckless strategy wins. */
  score: readonly [number, number];
  /** Share of the land's building levels a winner owns at the end. */
  bought: readonly [number, number];
  /** Share of a winner's gold left unspent at the end, at most. */
  unspent: number;
  /** Share of games the greedy and the safe strategy each win; neither wins more often than the balanced one. */
  leaningWon: readonly [number, number];
  /** The greedy strategy's mean night of loss comes at least this many nights before the safe one's. */
  leaningGap: number;
  /** Mean length of the last night of the reckless strategy, in seconds, at most. */
  lastNightSec: number;
}

const PLAN_13: LandGoals = {
  recklessWon: [0.4, 0.55], spread: 0.5, firstNightSec: [25, 40], nightSec: [60, 120], maxGapSec: 12, earlyPeak: 14,
  score: [6000, 8500], bought: [0.4, 0.55], unspent: 0.1, leaningWon: [0.15, 0.35], leaningGap: 2, lastNightSec: 180,
};

/** The lands with walls. A land of the march has goals of its own: `marchGoalsOf`. */
/**
 * The ladder of plan 34: each land is harder than the one before it for the same careless player.
 * Greenford, the first, asks 40–55% of him again (it asked 15–35% while the levels above it carried the
 * newcomer's share; the table by commit is in docs/balance/changes.md); the pass, the second, 30–45%.
 */
const GREENFORD: LandGoals = PLAN_13;
const STONEPASS: LandGoals = { ...PLAN_13, recklessWon: [0.3, 0.45] };

export const LAND_GOALS: Readonly<Record<string, LandGoals>> = { greenford: GREENFORD, stonepass: STONEPASS };

/** What a land of the march is asked (plans 25 and 32, with the reviews): by the rows of `MARCH_ROWS`, of `HOLD_ROWS` and the bot of the report. */
export const MARCH_GOALS = {
  /** Towers by their places win this often, with this much of the castle left after the last night. */
  mixWon: [0.9, 1], mixCastle: [0.3, 0.6],
  /** The same towers with infantry in the road under them win this often, with this much of the castle left: the infantry is worth its gold. */
  holdWon: [0.95, 1], holdCastle: [0.5, 0.8],
  /** Arrow towers alone win at least this much less often than the mix; tar alone and catapults alone, this much. */
  arrowsBelow: 0.2, oneKindBelow: 0.1,
  /** Troops without towers, and a wall of shields under one tar tower, win no more often than this. */
  troopsWon: 0, shieldwallWon: 0,
  /** The bot of the report builds no chain (plan 33): it is not to win here. */
  sensibleWon: [0, 0.1],
  /** The mix's last night lasts no longer than this on average, in seconds. */
  lastNightSec: 180,
} as const;

/**
 * The goals of a land of the march, checked against a run. Rows that were not run are skipped. There
 * is no goal for the score: nothing but the castle is struck there, and a win is worth what the castle kept.
 */
export function marchGoalsOf(stats: readonly StrategyStats[], limits: { nightSec: number } = { nightSec: 300 }): Goal[] {
  const by = new Map(stats.map((s) => [s.strategy, s]));
  const g = MARCH_GOALS;
  const goals: Goal[] = [];
  const mix = by.get('towers-mix');
  if (mix) {
    goals.push({ goal: `«Башни по местам» побеждают в ${range(g.mixWon)} партий`, ok: within(mix.won, g.mixWon), actual: pct(mix.won) });
    goals.push({
      goal: `У них после десятой ночи остаётся ${range(g.mixCastle)} замка`, ok: mix.castleOfWinners !== null && within(mix.castleOfWinners, g.mixCastle),
      actual: mix.castleOfWinners === null ? 'побед нет' : pct(mix.castleOfWinners),
    });
    const last = mix.nights[mix.nights.length - 1]?.seconds ?? null;
    goals.push({ goal: `Их десятая ночь длится в среднем не дольше ${g.lastNightSec} секунд`, ok: last !== null && last <= g.lastNightSec, actual: last === null ? '—' : `${last.toFixed(0)} с` });
    const below = (id: string, title: string, by_: number): void => {
      const row = by.get(id);
      if (row) goals.push({ goal: `«${title}» побеждают реже «башен по местам» хотя бы на ${Math.round(by_ * 100)} пунктов`, ok: mix.won - row.won >= by_ - 1e-9, actual: `${pct(row.won)} против ${pct(mix.won)}` });
    };
    below('towers-arrows', 'Только стрелковые башни', g.arrowsBelow);
    below('towers-tar', 'Только смоляные башни', g.oneKindBelow);
    below('towers-catapult', 'Только камнемёты', g.oneKindBelow);
  }
  const hold = by.get('towers-mix-hold');
  if (hold) {
    goals.push({ goal: `«Башни по местам и пехота под ними» побеждают в ${range(g.holdWon)} партий`, ok: within(hold.won, g.holdWon), actual: pct(hold.won) });
    goals.push({
      goal: `У них после десятой ночи остаётся ${range(g.holdCastle)} замка`, ok: hold.castleOfWinners !== null && within(hold.castleOfWinners, g.holdCastle),
      actual: hold.castleOfWinners === null ? 'побед нет' : pct(hold.castleOfWinners),
    });
  }
  const tarHold = by.get('towers-tar-hold');
  if (tarHold && hold) goals.push({ goal: `«Только смоляные башни и пехота под ними» побеждают реже «башен по местам с пехотой» хотя бы на ${Math.round(g.oneKindBelow * 100)} пунктов`, ok: hold.won - tarHold.won >= g.oneKindBelow - 1e-9, actual: `${pct(tarHold.won)} против ${pct(hold.won)}` });
  const wall = by.get('shieldwall');
  if (wall) goals.push({ goal: '«Стена щитоносцев под одной смоляной башней» не побеждает', ok: wall.won <= g.shieldwallWon, actual: pct(wall.won) });
  const troops = by.get('troops');
  if (troops) goals.push({ goal: '«Только войска» не побеждают', ok: troops.won <= g.troopsWon, actual: pct(troops.won) });
  const king = by.get('king-only');
  if (king) goals.push({ goal: '«Один король» не побеждает', ok: king.won === 0, actual: pct(king.won) });
  const sensible = by.get('sensible');
  if (sensible) goals.push({ goal: `«Разумная» побеждает в ${range(g.sensibleWon)} партий`, ok: within(sensible.won, g.sensibleWon), actual: pct(sensible.won) });
  for (const s of stats) {
    goals.push({
      goal: `Никто не застревает, ни одна ночь не упирается в предел («${s.strategy}»)`,
      ok: s.unstuck === 0 && s.hung === 0 && s.refused === 0 && s.longestNight < limits.nightSec,
      actual: `застрявших ${s.unstuck}, зависших ночей ${s.hung}, отказов ${s.refused}, самая долгая ночь ${s.longestNight.toFixed(0)} с`,
    });
  }
  return goals;
}

const range = ([lo, hi]: readonly [number, number]): string => `${Math.round(lo * 100)}–${Math.round(hi * 100)}%`;
const within = (x: number, [lo, hi]: readonly [number, number]): boolean => x >= lo && x <= hi;

/**
 * The goals of the balance for a land (the first by default), checked against a run: the rows of one
 * loadout, found by their keys `strategy@loadout`. Strategies that were not run are skipped.
 */
export function goalsOf(stats: readonly StrategyStats[], land: LandGoals = LAND_GOALS.greenford, loadout = 'base'): Goal[] {
  const rows = new Map(stats.map((s) => [s.key, s]));
  const by = { get: (id: string): StrategyStats | undefined => rows.get(`${id}@${loadout}`) };
  const goals: Goal[] = [];
  const losses = (s: StrategyStats): string => s.lostOn.map((n, i) => (n > 0 ? `ночь ${i + 1}: ${n}` : '')).filter(Boolean).join(', ') || 'поражений нет';
  /** The share of games lost on one of the given nights. */
  const lostWithin = (s: StrategyStats, from: number, to: number): number =>
    s.games === 0 ? 0 : s.lostOn.slice(from - 1, to).reduce((a, b) => a + b, 0) / s.games;

  const passive = by.get('passive');
  if (passive) {
    goals.push({ goal: '«Пассивная» выигрывает первую ночь', ok: passive.nights[0].held >= 0.95, actual: `удержали ${pct(passive.nights[0].held)}` });
    goals.push({ goal: '«Пассивная» проигрывает на второй или третьей ночи', ok: lostWithin(passive, 2, 3) >= 0.95, actual: losses(passive) });
  }
  const economy = by.get('economy');
  if (economy) goals.push({ goal: '«Только хозяйство» проигрывает не позже ночи 4', ok: lostWithin(economy, 1, 4) >= 0.95, actual: losses(economy) });
  const defence = by.get('defence');
  if (defence && economy) {
    goals.push({ goal: '«Только оборона» доживает дальше «только хозяйства»', ok: defence.survived > economy.survived, actual: `${defence.survived.toFixed(2)} ночи против ${economy.survived.toFixed(2)}` });
  }
  if (defence) goals.push({ goal: '«Только оборона» побеждает реже, чем в 30% партий', ok: defence.won < 0.3, actual: pct(defence.won) });
  const reckless = by.get('reckless');
  if (reckless) {
    goals.push({ goal: `«Разумная, король напролом» побеждает в ${range(land.recklessWon)} партий`, ok: within(reckless.won, land.recklessWon), actual: pct(reckless.won) });
    // A gentle slope, not a cliff: the losses fall on several nights.
    const lost = reckless.lostOn.reduce((a, b) => a + b, 0);
    const most = Math.max(...reckless.lostOn);
    goals.push({
      goal: `Ни на одну ночь не приходится больше ${pct(land.spread)} её поражений`, ok: lost > 0 && most / lost <= land.spread,
      actual: lost === 0 ? 'поражений нет' : `больше всего — ${pct(most / lost)}; ${losses(reckless)}`,
    });
    const first = reckless.nights[0]?.seconds ?? null;
    goals.push({
      goal: `Первая ночь — бой в ${land.firstNightSec[0]}–${land.firstNightSec[1]} секунд`, ok: first !== null && first >= land.firstNightSec[0] && first <= land.firstNightSec[1],
      actual: first === null ? '—' : `${first.toFixed(0)} с`,
    });
    const lengths = reckless.nights.slice(1).filter((n) => n.seconds !== null).map((n) => n.seconds!);
    const average = lengths.length === 0 ? null : lengths.reduce((a, b) => a + b, 0) / lengths.length;
    goals.push({
      goal: `Ночи 2–10 длятся в среднем ${land.nightSec[0]}–${land.nightSec[1]} секунд`, ok: average !== null && average >= land.nightSec[0] && average <= land.nightSec[1],
      actual: average === null ? 'ночей нет' : `${average.toFixed(0)} с; от ${Math.min(...lengths).toFixed(0)} до ${Math.max(...lengths).toFixed(0)} с`,
    });
    const last = reckless.nights[reckless.nights.length - 1]?.seconds ?? null;
    if (last !== null) goals.push({ goal: `Последняя ночь длится в среднем не дольше ${land.lastNightSec} секунд`, ok: last <= land.lastNightSec, actual: `${last.toFixed(0)} с` });
    const gap = Math.max(...reckless.nights.map((n) => n.gap));
    goals.push({
      goal: `Передышка между накатами не дольше ${land.maxGapSec} секунд`, ok: gap <= land.maxGapSec,
      actual: `самая длинная — ${gap.toFixed(0)} с; по ночам: ${reckless.nights.map((n) => n.gap.toFixed(0)).join(', ')}`,
    });
    const score = reckless.scoreOfWinners;
    goals.push({
      goal: `Победа приносит в среднем ${land.score[0]}–${land.score[1]} очков`, ok: score !== null && score >= land.score[0] && score <= land.score[1],
      actual: score === null ? 'побед нет' : `${score.toFixed(0)}; падений короля за бой — ${(reckless.fallsOfWinners ?? 0).toFixed(1)}`,
    });
  }
  if (reckless) {
    // The dilemma of the economy: a winner has bought much, never all, and has spent what he had.
    const bought = reckless.boughtByWinners;
    goals.push({
      goal: `Победитель купил ${range(land.bought)} улучшений, и никогда не все`,
      ok: bought !== null && within(bought, land.bought) && (reckless.mostBought ?? 1) < 1,
      actual: bought === null ? 'побед нет' : `в среднем ${pct(bought)}, самое большее ${pct(reckless.mostBought ?? 0)}`,
    });
    const unspent = reckless.unspentByWinners;
    goals.push({
      goal: `У победителя не потрачено меньше ${pct(land.unspent)} золота`, ok: unspent !== null && unspent < land.unspent,
      actual: unspent === null ? 'побед нет' : pct(unspent),
    });
    goals.push({ goal: 'Нет дня со 2-го по 10-й, когда покупать нечего', ok: reckless.idleDays === 0, actual: `таких дней ${reckless.idleDays}` });
  }
  const greedy = by.get('greedy'), safe = by.get('safe');
  if (reckless && greedy) {
    goals.push({
      goal: `«Жадная» побеждает в ${range(land.leaningWon)} партий и не чаще сбалансированной`, ok: within(greedy.won, land.leaningWon) && greedy.won <= reckless.won,
      actual: `${pct(greedy.won)} против ${pct(reckless.won)}; ${losses(greedy)}`,
    });
  }
  if (reckless && safe) {
    goals.push({
      goal: `«Осторожная» побеждает в ${range(land.leaningWon)} партий и не чаще сбалансированной`, ok: within(safe.won, land.leaningWon) && safe.won <= reckless.won,
      actual: `${pct(safe.won)} против ${pct(reckless.won)}; ${losses(safe)}`,
    });
  }
  if (greedy && safe) {
    const early = greedy.lossNight, late = safe.lossNight;
    goals.push({
      goal: `«Жадная» проигрывает хотя бы на ${land.leaningGap} ночи раньше «осторожной»`, ok: early !== null && late !== null && late - early >= land.leaningGap,
      actual: `средняя ночь поражения: ${num(early, 1)} и ${num(late, 1)}`,
    });
  }
  const alone = by.get('alone');
  if (alone) {
    goals.push({
      goal: 'Король напролом без построек не удерживает вторую ночь', ok: lostWithin(alone, 1, 2) >= 0.9,
      actual: losses(alone),
    });
  }
  const towers = by.get('towers');
  if (towers) goals.push({ goal: '«Только башни» побеждают реже, чем в 30% партий', ok: towers.won < 0.3, actual: `${pct(towers.won)}; ${losses(towers)}` });
  const kite = by.get('kite');
  if (kite) goals.push({ goal: '«Король водит и бьёт» не выигрывает вторую ночь', ok: kite.nights[1].played === 0 || kite.nights[1].held <= 0.05, actual: kite.nights[1].played === 0 ? 'до второй ночи не дошли' : `удержали ${pct(kite.nights[1].held)}` });
  for (const s of stats) {
    if (s.hung > 0) goals.push({ goal: `Нет зависших ночей («${s.key}»)`, ok: false, actual: `${s.hung}` });
    if (s.refused > 0) goals.push({ goal: `Стратегия не получает отказов («${s.key}»)`, ok: false, actual: `${s.refused}` });
  }
  return goals;
}
