import { describe, expect, it } from 'vitest';
import { LAND_GOALS, freeNight, goalsOf, marchGoalsOf, renderReport, statsOf, type GameRecord, type NightRecord, type StrategyStats } from '../../src/balance';

const night = (n: number, result: NightRecord['result'], income = 5, seconds = 60, castle = 1): NightRecord =>
  ({ night: n, result, seconds, castle, goldLeft: 0, income, lost: 0, kingFell: 0, unstuck: 0, gap: 0, peak: 0, idle: 0, wallsFell: 0, buildingsLost: 0, yard: 0, yardPeak: 0, castleLost: 1 - castle, ramsCame: 0, ramsKilled: 0 });
const record = (strategy: string, nights: NightRecord[], won = false): GameRecord => ({
  strategy, seed: 1, won, survived: nights.filter((n) => n.result === 'held').length,
  earned: nights.reduce((sum, n) => sum + n.income, 0), score: 0, bought: 0.5, goldLeft: 0, unspent: 0.02, idleDays: 0, nights, refused: [],
});

describe('the numbers of a run', () => {
  it('count wins, nights survived, and on which night battles were lost', () => {
    const games = [
      record('x', [night(1, 'held'), night(2, 'lost', 0, 30, 0)]),
      record('x', [night(1, 'held', 5, 40, 0.5), night(2, 'held', 7, 80), night(3, 'lost', 0)]),
      record('x', [night(1, 'held'), night(2, 'held'), night(3, 'held')], true),
      record('x', [night(1, 'hung', 0, 400)]),
    ];
    const s = statsOf('x', games, 3);
    expect(s).toMatchObject({ key: 'x@base', strategy: 'x', games: 4, won: 0.25, survived: 1.5, lostOn: [0, 1, 1], hung: 1, refused: 0, longestNight: 400, earnedByWinners: 15 });
    expect(s.nights[0]).toEqual({ night: 1, played: 4, held: 0.75, castle: 2.5 / 3, seconds: (60 + 40 + 60) / 3, earned: 5, gap: 0, peak: 0, idle: 0 });
    expect(s.nights[1]).toMatchObject({ played: 3, held: 2 / 3, earned: 11 });
    expect(s.nights[2]).toMatchObject({ played: 2, held: 0.5 });
  });

  it('have no means for a night nobody held, and none for winners when nobody won', () => {
    const s = statsOf('x', [record('x', [night(1, 'lost', 0)])], 2);
    expect(s.nights[0]).toMatchObject({ played: 1, held: 0, castle: null, seconds: null, earned: null });
    expect(s.nights[1]).toMatchObject({ played: 0, held: 0 });
    expect(s.earnedByWinners).toBeNull();
    expect(statsOf('x', [], 2)).toMatchObject({ games: 0, won: 0, survived: 0 });
  });

  it('are checked against the goals of the design, strategy by strategy', () => {
    const lostOn2 = Array.from({ length: 20 }, () => record('passive', [night(1, 'held'), night(2, 'lost', 0)]));
    const goals = goalsOf([statsOf('passive', lostOn2, 10)]);
    expect(goals.map((g) => g.ok)).toEqual([true, true]);
    const tooStrong = Array.from({ length: 20 }, () => record('passive', [night(1, 'held'), night(2, 'held'), night(3, 'held'), night(4, 'lost', 0)]));
    expect(goalsOf([statsOf('passive', tooStrong, 10)]).map((g) => g.ok)).toEqual([true, false]);
    const hung = goalsOf([statsOf('economy', [record('economy', [night(1, 'hung')])], 10)]);
    expect(hung.some((g) => !g.ok && g.goal.includes('зависших'))).toBe(true);
  });

  it('ask the careless player\'s game for a win in 40–55%, losses spread over the nights, nights of the right length, short breathers; the peak of the first nights is no goal any more (plan 20a)', () => {
    const nightOf = (n: number, result: NightRecord['result'], seconds: number, gap = 3, peak = 12): NightRecord => ({ ...night(n, result, 16, seconds), gap, peak });
    const won = (first = 30, later = 80, gap = 3, peak = 12) => ({ ...record('reckless', Array.from({ length: 10 }, (_, i) => nightOf(i + 1, 'held', i === 0 ? first : later, gap, i < 3 ? peak : 40)), true), score: 7000 });
    const lostOn = (n: number) => record('reckless', [...Array.from({ length: n - 1 }, (_, i) => nightOf(i + 1, 'held', i === 0 ? 30 : 80)), nightOf(n, 'lost', 50)]);
    const spread = [...Array.from({ length: 9 }, () => won()), ...[6, 7, 7, 8, 8, 8, 9, 9, 9, 10, 10].map(lostOn)];
    const ok = (games: GameRecord[], goal: string, land = LAND_GOALS.greenford) => goalsOf([statsOf('reckless', games, 10)], land).find((g) => g.goal.startsWith(goal))!.ok;
    // The ladder (plan 34): the pass, the second land, asks for 30–45% — 9 of 20 is the most it allows, 5 of 20 too few.
    expect(ok(spread, '«Разумная, король напролом» побеждает в 30–45%', LAND_GOALS.stonepass)).toBe(true);
    expect(ok([...spread.slice(0, 5), ...spread.slice(9), ...[6, 7, 9, 10].map(lostOn)], '«Разумная, король напролом» побеждает в 30–45%', LAND_GOALS.stonepass)).toBe(false);
    for (const goal of ['«Разумная, король напролом» побеждает в 40–55%', 'Ни на одну ночь', 'Последняя ночь длится в среднем не дольше 180', 'Первая ночь — бой в 25–40', 'Ночи 2–10 длятся в среднем 60–120', 'Передышка между накатами не дольше 12', 'Победа приносит в среднем 6000–8500']) {
      expect(ok(spread, goal), goal).toBe(true);
    }
    const others = spread.slice(9);
    expect(ok([...Array.from({ length: 9 }, () => won()), ...Array.from({ length: 11 }, () => lostOn(8))], 'Ни на одну ночь')).toBe(false);
    expect(ok(Array.from({ length: 20 }, () => won()), '«Разумная, король напролом» побеждает')).toBe(false);
    expect(ok([...Array.from({ length: 9 }, () => won(12)), ...others], 'Первая ночь')).toBe(false);
    expect(ok([...Array.from({ length: 9 }, () => won(30, 200)), ...others], 'Ночи 2–10')).toBe(false);
    expect(ok([...Array.from({ length: 9 }, () => won(30, 200)), ...others], 'Последняя ночь')).toBe(false);
    expect(ok([...Array.from({ length: 9 }, () => won(30, 80, 26)), ...others], 'Передышка')).toBe(false);
    expect(goalsOf([statsOf('reckless', [...Array.from({ length: 9 }, () => won(30, 80, 3, 22)), ...others], 10)]).some((g) => g.goal.startsWith('На ночах 1–3'))).toBe(false);
    expect(ok([...Array.from({ length: 9 }, () => ({ ...won(), score: 9700 })), ...others], 'Победа приносит')).toBe(false);
  });

  it('ask the winner to have bought much and never all, to have spent his gold, and never to have had nothing to buy', () => {
    const won = (over: Partial<GameRecord> = {}): GameRecord => ({ ...record('reckless', Array.from({ length: 10 }, (_, i) => night(i + 1, 'held')), true), ...over });
    const ok = (games: GameRecord[], goal: string) => goalsOf([statsOf('reckless', games, 10)]).find((g) => g.goal.startsWith(goal))!.ok;
    expect(ok([won(), won({ bought: 0.46 })], 'Победитель купил 40–55%')).toBe(true);
    expect(ok([won({ bought: 0.3 })], 'Победитель купил')).toBe(false);
    expect(ok([won({ bought: 0.9 })], 'Победитель купил')).toBe(false);
    // One who has bought everything fails the goal even when the mean is in the range.
    expect(ok([won({ bought: 1 }), won({ bought: 0 })], 'Победитель купил')).toBe(false);
    expect(ok([won()], 'У победителя не потрачено меньше 10%')).toBe(true);
    expect(ok([won({ unspent: 0.3 })], 'У победителя не потрачено')).toBe(false);
    expect(ok([won()], 'Нет дня со 2-го по 10-й')).toBe(true);
    expect(ok([won({ idleDays: 2 })], 'Нет дня со 2-го по 10-й')).toBe(false);
    expect(statsOf('reckless', [won({ bought: 0.5 }), won({ bought: 0.7, idleDays: 1 })], 10)).toMatchObject({ boughtByWinners: 0.6, mostBought: 0.7, unspentByWinners: 0.02, idleDays: 1, lossNight: null });
  });

  it('ask the greedy and the safe buying to win in 15–35% and never more often than the balanced one, the greedy losing two nights earlier', () => {
    const won = (strategy: string) => record(strategy, Array.from({ length: 10 }, (_, i) => night(i + 1, 'held')), true);
    const lostOn = (strategy: string, n: number) => record(strategy, [...Array.from({ length: n - 1 }, (_, i) => night(i + 1, 'held')), night(n, 'lost', 0)]);
    const of = (strategy: string, wins: number, lossNight: number) => statsOf(strategy, [...Array.from({ length: wins }, () => won(strategy)), ...Array.from({ length: 20 - wins }, () => lostOn(strategy, lossNight))], 10);
    const goal = (stats: StrategyStats[], start: string) => goalsOf(stats).find((g) => g.goal.startsWith(start))!.ok;
    const balanced = of('reckless', 9, 8);
    expect(goal([balanced, of('greedy', 7, 4)], '«Жадная» побеждает в 15–35% партий и не чаще сбалансированной')).toBe(true);
    expect(goal([balanced, of('greedy', 2, 4)], '«Жадная» побеждает')).toBe(false);
    expect(goal([balanced, of('greedy', 11, 4)], '«Жадная» побеждает')).toBe(false);
    expect(goal([balanced, of('safe', 5, 9)], '«Осторожная» побеждает в 15–35% партий и не чаще сбалансированной')).toBe(true);
    expect(goal([balanced, of('safe', 20, 9)], '«Осторожная» побеждает')).toBe(false);
    // In the range, and still more often than the balanced one.
    expect(goal([of('reckless', 5, 8), of('safe', 7, 9)], '«Осторожная» побеждает')).toBe(false);
    expect(goal([of('greedy', 7, 4), of('safe', 7, 9)], '«Жадная» проигрывает хотя бы на 2 ночи раньше')).toBe(true);
    expect(goal([of('greedy', 7, 8), of('safe', 7, 9)], '«Жадная» проигрывает')).toBe(false);
    expect(goal([of('greedy', 7, 9), of('safe', 7, 4)], '«Жадная» проигрывает')).toBe(false);
    expect(of('greedy', 7, 4).lossNight).toBe(4);
  });

  it('ask the careless king alone to lose by the second night, and nothing of the clumsy king or of towers against the defence', () => {
    const lostOn = (strategy: string, n: number) => record(strategy, [...Array.from({ length: n - 1 }, (_, i) => night(i + 1, 'held')), night(n, 'lost', 0)]);
    const goal = (stats: StrategyStats[], start: string) => goalsOf(stats).find((g) => g.goal.startsWith(start));
    const alone = (n: number) => statsOf('alone', Array.from({ length: 20 }, () => lostOn('alone', n)), 10);
    expect(goal([alone(2)], 'Король напролом без построек не удерживает вторую ночь')!.ok).toBe(true);
    expect(goal([alone(4)], 'Король напролом без построек')!.ok).toBe(false);
    const others = [statsOf('sensible', [lostOn('sensible', 8)], 10), statsOf('defence', [lostOn('defence', 6)], 10), statsOf('towers', [lostOn('towers', 6)], 10)];
    expect(goal(others, '«Разумная» с неуклюжим')).toBeUndefined();
    expect(goal(others, '«Только башни» доживает')).toBeUndefined();
  });

  it('count the nights that cost nothing: the castle untouched, nothing lost, the king on his feet', () => {
    const fell = { ...night(3, 'held'), kingFell: 1 }, lost = { ...night(4, 'held'), lost: 1 };
    const games = [
      record('x', [night(1, 'held'), night(2, 'held', 5, 60, 0.9), fell, lost, night(5, 'held')], true),
      record('x', [night(1, 'held'), night(2, 'lost', 0, 30, 0)]),
    ];
    expect([night(1, 'held'), night(2, 'held', 5, 60, 0.9), fell, lost, night(5, 'lost', 0, 30, 0), night(6, 'hung')].map(freeNight)).toEqual([true, false, false, false, false, false]);
    expect(statsOf('x', games, 5).freeNights).toBe((2 + 1) / 2);
    // And what a winner's castle kept after the last night.
    expect(statsOf('x', [record('x', [night(1, 'held', 5, 60, 0.7)], true), record('x', [night(1, 'held', 5, 60, 0.5)], true), record('x', [night(1, 'lost', 0, 30, 0)])], 1).castleOfWinners).toBeCloseTo(0.6);
    expect(statsOf('x', [record('x', [night(1, 'lost', 0, 30, 0)])], 1).castleOfWinners).toBeNull();
  });

  it('ask a land of the march its own: towers by their places win, towers of one kind and troops do not, nobody is stuck', () => {
    const won = (row: string, castle = 0.7, seconds = 150) => record(row, Array.from({ length: 10 }, (_, i) => night(i + 1, 'held', 5, i === 9 ? seconds : 60, i === 9 ? castle : 1)), true);
    const lost = (row: string) => record(row, [...Array.from({ length: 9 }, (_, i) => night(i + 1, 'held')), night(10, 'lost', 0, 100, 0)]);
    const row = (id: string, wins: number, of = 10, castle = 0.4) => statsOf(id, [...Array.from({ length: wins }, () => won(id, castle)), ...Array.from({ length: of - wins }, () => lost(id))], 10);
    const table = (stats: StrategyStats[]) => Object.fromEntries(marchGoalsOf(stats).map((g) => [g.goal, g.ok]));

    const good = table([
      row('towers-mix', 10), row('towers-arrows', 8), row('towers-tar', 9), row('towers-catapult', 0), row('troops', 0), row('king-only', 0), row('sensible', 0),
      row('towers-mix-hold', 10, 10, 0.7), row('towers-tar-hold', 9), row('shieldwall', 0),
    ]);
    expect(Object.values(good).every(Boolean), JSON.stringify(good)).toBe(true);
    expect(Object.keys(good)).toHaveLength(9 + 4 + 10);

    const bad = table([row('towers-mix', 10, 10, 0.7), row('towers-arrows', 9), row('towers-tar', 10), row('troops', 1), row('king-only', 1), row('sensible', 8), row('towers-mix-hold', 9, 10, 0.4), row('towers-tar-hold', 9), row('shieldwall', 1)]);
    expect(bad['«Башни по местам» побеждают в 90–100% партий']).toBe(true);
    expect(bad['У них после десятой ночи остаётся 30–60% замка']).toBe(false);
    expect(bad['«Башни по местам и пехота под ними» побеждают в 95–100% партий']).toBe(false);
    expect(bad['У них после десятой ночи остаётся 50–80% замка']).toBe(false);
    expect(bad['«Только смоляные башни и пехота под ними» побеждают реже «башен по местам с пехотой» хотя бы на 10 пунктов']).toBe(false);
    expect(bad['«Стена щитоносцев под одной смоляной башней» не побеждает']).toBe(false);
    expect(bad['«Только стрелковые башни» побеждают реже «башен по местам» хотя бы на 20 пунктов']).toBe(false);
    expect(bad['«Только смоляные башни» побеждают реже «башен по местам» хотя бы на 10 пунктов']).toBe(false);
    expect(bad['«Только войска» не побеждают']).toBe(false);
    expect(bad['«Один король» не побеждает']).toBe(false);
    expect(bad['«Разумная» побеждает в 0–10% партий']).toBe(false);

    // The last night too long on average, one night at the limit, an enemy rescued from being stuck.
    expect(table([statsOf('towers-mix', [won('towers-mix', 0.7, 200)], 10)])['Их десятая ночь длится в среднем не дольше 180 секунд']).toBe(false);
    const atLimit = table([statsOf('towers-mix', [won('towers-mix', 0.7, 300)], 10)]);
    expect(atLimit['Никто не застревает, ни одна ночь не упирается в предел («towers-mix»)']).toBe(false);
    const stuck = record('troops', [{ ...night(1, 'held'), unstuck: 1 }, night(2, 'lost', 0, 30, 0)]);
    expect(table([statsOf('troops', [stuck], 10)])['Никто не застревает, ни одна ночь не упирается в предел («troops»)']).toBe(false);
    // A land of the march is not among the lands with walls.
    expect(Object.hasOwn(LAND_GOALS, 'serpentine')).toBe(false);
  });

  it('ask every land the same', () => {
    expect(Object.keys(LAND_GOALS).sort()).toEqual(['greenford', 'stonepass']);
    const stats = [statsOf('passive', [record('passive', [night(1, 'held'), night(2, 'lost', 0)])], 10)];
    expect(goalsOf(stats)).toEqual(goalsOf(stats, LAND_GOALS.greenford));
    expect(goalsOf(stats, LAND_GOALS.stonepass)).toEqual(goalsOf(stats));
  });

  it('make a page with a row per strategy, a row per goal and a table of nights per strategy', () => {
    const stats = [statsOf('passive', [record('passive', [night(1, 'held'), night(2, 'lost', 0)])], 2)];
    const page = renderReport('Прогон', stats, { passive: 'Пассивная' }, goalsOf(stats));
    expect(page).toContain('# Прогон');
    expect(page).toContain('| Пассивная | 1 | 0% | 1.00 |');
    expect(page).toContain('## Цели баланса');
    expect(page).toContain('| 2 | 1 | 0% | 1 | — | — | — |');
  });
});
