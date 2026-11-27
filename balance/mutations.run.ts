/**
 * Plan 26: what each mutation costs the bots. On one land and level, for each bot and each loadout of
 * perks: a row without mutations, a row for every mutation alone and a row for each of the three
 * telling triples — the same seeds for all, so that the rows pair.
 *
 *   RUN=mutations npm run balance                    everything, 200 seeds a row
 *   RUN=mutations SHARD=3/14 npm run balance         one part of fourteen (by rows), written to balance/.out/mutations/3-of-14.json
 *   RUN=mutations MERGE=1 npm run balance            plays nothing: puts the parts together and prints the table
 *   BOTS=ownerline,sensible                          the bots (these by default); the page of the docs is from BOTS=owner6
 *                                                    with LOADOUTS=loan+royalBow+army+masons, and BOTS=sensible
 *   LOADOUTS=banner+unbreakable+loan+masons,banner+unbreakable+masons   the perks (the default loadout and the same without «Ссуда»)
 *   SETS=horde,horde+hardened+swift                  only these sets of mutations (the row without is always played)
 *   SEEDS=200  LAND=greenford  DIFFICULTY=normal  OUT=mutations
 *   NIGHTSEC=900                                     how long a night may last before it is given up as hung (300): to tell «long» from «stuck»
 *
 * The table gives, for a row: wins, the points of wins and the free nights the mutations took (paired
 * with the row without), the longest night and the hung nights; and, for each mutation alone, the
 * score it should give by the rule of the plan: `10 × clamp(round(free nights lost + points of wins lost / 10), 1, 5)`.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { LIMITS, paired, pairedMeans, playGame, shardOf, strategyOf, type GameRecord, type NightRecord } from '../src/balance';
import { CONTENT } from '../src/content';
import { contentOf } from './lib/replays';
import { createWorld, offeredMutations } from '../src/sim';
import { treeOf } from './lib/run';

const LAND = process.env.LAND ?? 'greenford';
const DIFFICULTY = process.env.DIFFICULTY ?? 'normal';
const SEEDS = Number(process.env.SEEDS ?? 200);
const NIGHTSEC = Number(process.env.NIGHTSEC ?? LIMITS.nightSec);
const list = (raw: string | undefined, otherwise: string[]): string[] => (raw ? raw.split(',').map((x) => x.trim()).filter(Boolean) : otherwise);
const DEFAULT = CONTENT.economy.defaultLoadout?.perks ?? [];
const BOTS = list(process.env.BOTS, ['ownerline', 'sensible']);
const LOADOUTS = list(process.env.LOADOUTS, [DEFAULT.join('+'), DEFAULT.filter((id) => id !== 'loan').join('+')]);
/** The three telling triples of the plan: the enemies', the player's own, and the mixed one. */
export const TRIPLES = ['horde+hardened+swift', 'poverty+fragileKing+costOfError', 'horde+poverty+costOfError'];
const NONE = '-';

interface Row { bot: string; perks: string; set: string; nightSec: number; games: Slim[] }
/** What the table needs of a battle. */
interface Slim { won: boolean; survived: number; score: number; free: number; kingFell: number; longest: number; hung: number; refused: number }

const costly = (x: NightRecord): boolean => x.kingFell > 0 || x.lost > 0 || x.castleLost > 1e-9;
const slim = (g: GameRecord): Slim => ({
  won: g.won, survived: g.survived, score: g.score,
  free: g.nights.filter((x) => x.result === 'held' && !costly(x)).length,
  kingFell: g.nights.reduce((a, x) => a + x.kingFell, 0),
  longest: Math.max(0, ...g.nights.map((x) => x.seconds)), hung: g.nights.filter((x) => x.result === 'hung').length, refused: g.refused.length,
});
const ids = (plus: string): string[] => (plus === NONE ? [] : plus.split('+').filter(Boolean));

it('plays the rows of the mutations', () => {
  const content = contentOf(DIFFICULTY);
  const world = createWorld(content, LAND);
  const order = Object.keys(content.mods);
  const sorted = (plus: string): string => ids(plus).sort((a, b) => order.indexOf(a) - order.indexOf(b)).join('+') || NONE;
  const singles = offeredMutations(content, LAND);
  const sets = [NONE, ...list(process.env.SETS, [...singles, ...TRIPLES]).map(sorted)];
  const plan = BOTS.flatMap((bot) => LOADOUTS.flatMap((perks) => sets.map((set) => ({ bot, perks, set }))));
  const dir = `balance/.out/${process.env.OUT ?? 'mutations'}`;
  mkdirSync(dir, { recursive: true });
  const tree = treeOf();

  let rows: Row[];
  let played = tree;
  if (process.env.MERGE === '1') {
    const parts = readdirSync(dir).filter((f) => /^\d+-of-\d+\.json$/.test(f) || f === 'all.json').map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as { commit: string; dirty: boolean; rows: Row[] });
    rows = parts.flatMap((p) => p.rows);
    // The table names what its parts were played on, not the tree it is put together on.
    played = { commit: [...new Set(parts.map((p) => p.commit))].join(', '), dirty: parts.some((p) => p.dirty) };
  } else {
    const shard = process.env.SHARD ? shardOf(process.env.SHARD) : undefined;
    rows = plan.filter((_, i) => !shard || i % shard.n === shard.k).map(({ bot, perks, set }) => ({
      bot, perks, set, nightSec: NIGHTSEC,
      games: Array.from({ length: SEEDS }, (_, i) => slim(playGame(world, strategyOf(bot), i + 1, { ...LIMITS, nightSec: NIGHTSEC, loadout: { perks: ids(perks), mutations: ids(set) } }))),
    }));
    writeFileSync(`${dir}/${shard ? `${shard.k}-of-${shard.n}` : 'all'}.json`, JSON.stringify({ commit: tree.commit, dirty: tree.dirty, land: LAND, difficulty: DIFFICULTY, seeds: SEEDS, rows }));
    if (shard) { console.log(`MUT shard ${shard.k} of ${shard.n}: ${rows.length} rows`); return; }
  }

  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const f1 = (x: number): string => x.toFixed(1);
  const out: string[] = [`MUT ${LAND}, ${DIFFICULTY}, ${SEEDS} seeds, commit ${played.commit}${played.dirty ? ' (dirty)' : ''}`];
  /** By mutation alone: the cost to each bot's rows, for the score. */
  const cost: Record<string, Record<string, number>> = {};
  for (const bot of BOTS) for (const perks of LOADOUTS) {
    const base = rows.find((r) => r.bot === bot && r.perks === perks && r.set === NONE);
    if (!base) continue;
    out.push('', `### ${bot} · ${perks || 'no perks'}`, '', '| mutations | wins | wins lost, pts | free nights | free lost | nights survived | score | king falls | longest night, s | hung | refused | limit, s |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const set of sets) {
      // A row played again with a longer limit stands in place of the first.
      const r = rows.filter((x) => x.bot === bot && x.perks === perks && x.set === set).sort((a, b) => b.nightSec - a.nightSec)[0];
      if (!r) continue;
      const n = Math.min(r.games.length, base.games.length);
      const a = r.games.slice(0, n), b = base.games.slice(0, n);
      const wins = paired(b.map((g) => g.won), a.map((g) => g.won));
      const free = pairedMeans(b.map((g) => g.free), a.map((g) => g.free));
      const lostPts = wins.delta * 100, units = free.delta + lostPts / 10;
      if (!set.includes('+') && set !== NONE) (cost[set] ??= {})[`${bot} · ${perks}`] = units;
      out.push(`| ${set} | ${f1(mean(a.map((g) => (g.won ? 100 : 0))))}% | ${set === NONE ? '' : `${f1(lostPts)} ± ${f1(wins.se * 100)}`} | ${mean(a.map((g) => g.free)).toFixed(2)} | ${set === NONE ? '' : `${free.delta.toFixed(2)} ± ${free.se.toFixed(2)}`} | ${mean(a.map((g) => g.survived)).toFixed(2)} | ${Math.round(mean(a.map((g) => g.score)))} | ${mean(a.map((g) => g.kingFell)).toFixed(2)} | ${Math.max(0, ...a.map((g) => g.longest)).toFixed(0)} | ${a.reduce((s, g) => s + g.hung, 0)} | ${a.reduce((s, g) => s + g.refused, 0)} | ${r.nightSec} |`);
    }
  }
  const pctOf = (units: number): number => 10 * Math.min(5, Math.max(1, Math.round(units)));
  out.push('', '### The score of a mutation: 10 × clamp(round(free nights lost + points of wins lost / 10), 1, 5)', '', `| mutation | ${Object.keys(Object.values(cost)[0] ?? {}).join(' | ')} | now |`, `|---|${Object.keys(Object.values(cost)[0] ?? {}).map(() => '---').join('|')}|---|`);
  for (const [id, by] of Object.entries(cost)) out.push(`| ${id} | ${Object.values(by).map((u) => `${u.toFixed(2)} → +${pctOf(u)}%`).join(' | ')} | +${content.mods[id].scorePct ?? 0}% |`);
  const page = out.join('\n');
  writeFileSync(`${dir}/table.md`, page + '\n');
  // docs/balance/mutations.md is put together by hand from two tables of this run — the recorded build
  // with its own perks and the sensible bot with the default ones — with what was decided by them; the
  // page says how. The run itself writes only under balance/.out.
  console.log(page);
  console.log(`MUT rows ${rows.length}; games ${rows.reduce((a, r) => a + r.games.length, 0)}`);
}, 14_400_000);
