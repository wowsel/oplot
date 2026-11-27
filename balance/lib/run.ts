/**
 * What every balance run shares: which seeds it plays, in how many parts, and what it was played on.
 *
 *   BLOCK=tune | accept-1 | 1:200   the block of seeds (each run has its own default)
 *   SHARD=k/n                       play only the k-th of n parts and write it to balance/.out/<name>/<k>-of-<n>.json
 *   MERGE=1                         play nothing: put the parts in balance/.out/<name>/ together and report
 *   OUT=<name>                      the name of the folder in balance/.out (the run's own name by default)
 *   NIGHTS=<file.json | {"7":"…"}>  a candidate: nights replaced by records in the format of `night()`
 *   DIRTY=1                         play on a tree with changes that are in no commit; such a run goes into no report
 *   COMPARE=<name>                  pair the rows with those of balance/.out/<name>/merged.json
 *   LOADOUT=reserve+lastStand       the perks every row is played with (none by default)
 *
 * The files and git live here and not in src/balance, which knows only the simulation.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { CONTENT } from '../../src/content';
import { night } from '../../src/content/lands/surges';
import {
  LIMITS, blockOf, hashOf, mergeShards, ownerGames, paired, playGame, seedsOf, shardOf,
  type GameRecord, type OwnerGame, type Paired, type PlayLimits, type RunHeader, type SeedBlock, type ShardFile, type Strategy,
} from '../../src/balance';
import { createWorld, type Content, type Loadout, type World } from '../../src/sim';

/** The loadout every row of plan 20a is played with: none. */
export const BASE = 'base';
/**
 * The perks the rows of a run are played with, from LOADOUT (`LOADOUT=reserve`, `LOADOUT=reserve+lastStand`);
 * none when it is not set. The rows are then keyed `strategy@<perks>` and pair with the `@base` rows of another run.
 */
export function loadoutOf(): { name: string; loadout?: Loadout } {
  const raw = process.env.LOADOUT;
  if (!raw) return { name: BASE };
  const perks = raw.split('+').map((id) => id.trim()).filter((id) => id.length > 0);
  return { name: perks.join('+'), loadout: { perks, mutations: [] } };
}
export const keyOf = (strategy: string, loadout = loadoutOf().name): string => `${strategy}@${loadout}`;

const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8' }).trim();

/** The commit of the code and whether the tree has changes that are in no commit. */
export function treeOf(): { commit: string; dirty: boolean } {
  return { commit: git('rev-parse', '--short', 'HEAD'), dirty: git('status', '--porcelain').length > 0 };
}

/** The content with a candidate's nights in place of the land's own: `{ "7": "0: W r1 m3 | E h2; 12: …" }`. */
export function withNights(content: Content, landId: string, records: Readonly<Record<string, string>>): Content {
  const land = content.lands[landId];
  // The gates by the letters the nights are written with: the first letter of a gate's id.
  const gates = Object.fromEntries(land.gates.map((g) => [g.id[0].toUpperCase(), g.id]));
  const nights = land.nights.map((own, i) => (records[String(i + 1)] === undefined ? own : night(records[String(i + 1)], gates)));
  for (const key of Object.keys(records)) if (!(Number(key) >= 1 && Number(key) <= land.nights.length)) throw new Error(`NIGHTS: no night ${key}`);
  return { ...content, lands: { ...content.lands, [landId]: { ...land, nights } } };
}

/** The candidate named by NIGHTS, if any: a file of records or the records themselves. */
function candidate(): Record<string, string> | null {
  const raw = process.env.NIGHTS;
  if (!raw) return null;
  return JSON.parse(raw.trim().startsWith('{') ? raw : readFileSync(raw, 'utf8')) as Record<string, string>;
}

export interface RunPlan {
  /** The run's name: the folder of its parts unless OUT names another. */
  name: string;
  land: string;
  rows: readonly Strategy[];
  /** The block of seeds when BLOCK names none. */
  block: string;
  content?: Content;
  limits?: PlayLimits;
}

export interface RunResult {
  header: RunHeader;
  world: World;
  /** Games by the rows' keys, in the order of their seeds. */
  games: Record<string, GameRecord[]>;
  /** Seconds of playing, and games played; zero when the parts were only put together. */
  seconds: number;
  played: number;
  /** Where the parts and the merged games are. */
  dir: string;
}

/**
 * Plays the run's block, or one shard of it, or puts the shards together. Returns null when only a
 * shard was played: its part is on the disk and there is nothing to report yet.
 */
export function runBlock(plan: RunPlan): RunResult | null {
  const tree = treeOf();
  if (tree.dirty && process.env.DIRTY !== '1') throw new Error('the tree has changes that are in no commit: commit them, or set DIRTY=1 for a run that goes into no report');
  const nights = candidate();
  const content = nights ? withNights(plan.content ?? CONTENT, plan.land, nights) : plan.content ?? CONTENT;
  const world = createWorld(content, plan.land);
  const block: SeedBlock = blockOf(process.env.BLOCK ?? plan.block);
  const header: RunHeader = {
    run: plan.name, commit: tree.commit, dirty: tree.dirty, land: plan.land,
    nights: hashOf(world.land.nights), content: hashOf(content), block, rows: plan.rows.map((s) => keyOf(s.id)),
  };
  const dir = `balance/.out/${process.env.OUT ?? plan.name}`;
  mkdirSync(dir, { recursive: true });

  if (process.env.MERGE === '1') {
    const parts = readdirSync(dir).filter((f) => /^\d+-of-\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as ShardFile);
    if (parts.length === 0) throw new Error(`merge: no parts in ${dir}`);
    // The parts must be of this very code, these nights and this content.
    const stale = parts.find((p) => JSON.stringify(p.header) !== JSON.stringify(header));
    if (stale) throw new Error(`merge: shard ${stale.shard.k} was played on something else: ${JSON.stringify(stale.header)} against ${JSON.stringify(header)}`);
    const merged = mergeShards(parts);
    writeFileSync(`${dir}/merged.json`, JSON.stringify(merged));
    return { header, world, games: merged.games, seconds: 0, played: 0, dir };
  }

  const shard = process.env.SHARD ? shardOf(process.env.SHARD) : undefined;
  const seeds = seedsOf(block, shard);
  const started = Date.now();
  const games: Record<string, GameRecord[]> = {};
  const { loadout } = loadoutOf();
  const limits = loadout ? { ...(plan.limits ?? LIMITS), loadout } : plan.limits;
  for (const s of plan.rows) games[keyOf(s.id)] = seeds.map((seed) => playGame(world, s, seed, limits));
  const seconds = (Date.now() - started) / 1000, played = seeds.length * plan.rows.length;
  if (shard) {
    const part: ShardFile = { header, shard, games };
    writeFileSync(`${dir}/${shard.k}-of-${shard.n}.json`, JSON.stringify(part));
    console.log(`shard ${shard.k} of ${shard.n}: ${played} games in ${seconds.toFixed(0)} s, ${(seconds / Math.max(1, played)).toFixed(2)} s a game`);
    return null;
  }
  writeFileSync(`${dir}/merged.json`, JSON.stringify({ header, games }));
  return { header, world, games, seconds, played, dir };
}

/** The rows of another run, stored under its name, paired with these: wins on the same seeds. */
export function compareWith(name: string, result: RunResult): { other: RunHeader; rows: Record<string, Paired>; games: Record<string, GameRecord[]> } {
  const file = `balance/.out/${name}/merged.json`;
  if (!existsSync(file)) throw new Error(`COMPARE: no ${file}`);
  const stored = JSON.parse(readFileSync(file, 'utf8')) as { header: RunHeader; games: Record<string, GameRecord[]> };
  if (JSON.stringify(stored.header.block) !== JSON.stringify(result.header.block)) throw new Error(`COMPARE: ${name} was played on other seeds`);
  const rows: Record<string, Paired> = {};
  const games: Record<string, GameRecord[]> = {};
  for (const key of result.header.rows) {
    // A row played with perks pairs with the same strategy's row of the other run, whatever that one was played with.
    const strategy = key.split('@')[0];
    const thenKey = stored.games[key] ? key : Object.keys(stored.games).find((k) => k.split('@')[0] === strategy);
    const then = thenKey ? stored.games[thenKey] : undefined;
    if (!then) continue;
    rows[key] = paired(result.games[key].map((g) => g.won), then.map((g) => g.won));
    games[key] = then;
  }
  return { other: stored.header, rows, games };
}

/** The owner's games from docs/balance/owner-games.json; none when the file is not there. */
export function readOwnerGames(file = 'docs/balance/owner-games.json'): OwnerGame[] {
  return existsSync(file) ? ownerGames(JSON.parse(readFileSync(file, 'utf8'))) : [];
}

/** One line for the head of a report: what it was played on. */
export function headLine(h: RunHeader): string {
  return `Коммит ${h.commit}${h.dirty ? ' (грязное дерево — в отчёт не идёт)' : ''}; блок зёрен «${h.block.name}» (${h.block.first}…${h.block.first + h.block.count - 1}); ночи ${h.nights}, содержимое ${h.content}.`;
}
