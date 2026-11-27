/**
 * Seeds and shards of a balance run. A run plays a named block of seeds; several processes may share
 * it, each playing a shard, and their parts are put together afterwards. A part says what it was
 * played on, and parts that do not say the same are not put together.
 */
import type { GameRecord } from './play';

/** A named run of seeds: `count` of them from `first` on. */
export interface SeedBlock {
  name: string;
  first: number;
  count: number;
}

/** The block every candidate is measured on. */
export const TUNE: SeedBlock = { name: 'tune', first: 1, count: 800 };

/**
 * A block by its name: `tune` is seeds 1…800; `accept-N` is the N-th block of 1600 fresh seeds,
 * 10001…11600 for the first, 20001…21600 for the second. `first:count` names any other run of seeds.
 */
export function blockOf(name: string): SeedBlock {
  if (name === TUNE.name) return TUNE;
  const accept = /^accept-([1-9]\d*)$/.exec(name);
  if (accept) return { name, first: Number(accept[1]) * 10000 + 1, count: 1600 };
  const plain = /^([1-9]\d*):([1-9]\d*)$/.exec(name);
  if (plain) return { name, first: Number(plain[1]), count: Number(plain[2]) };
  throw new Error(`seed block: unknown "${name}"`);
}

export interface Shard { k: number; n: number }

/** A shard from its record `k/n`: the k-th of n, from 0. */
export function shardOf(text: string): Shard {
  const m = /^(\d+)\/([1-9]\d*)$/.exec(text);
  const shard = m ? { k: Number(m[1]), n: Number(m[2]) } : null;
  if (!shard || shard.k >= shard.n) throw new Error(`shard: bad "${text}"`);
  return shard;
}

/** The seeds of a block, or those of one shard of it: the seeds for which `(seed − first) % n === k`. */
export function seedsOf(block: SeedBlock, shard?: Shard): number[] {
  const out: number[] = [];
  for (let i = 0; i < block.count; i += 1) if (!shard || i % shard.n === shard.k) out.push(block.first + i);
  return out;
}

/** A short hash of anything that can be written as JSON; what cannot be (a function) does not count. */
export function hashOf(value: unknown): string {
  const text = JSON.stringify(value) ?? '';
  // Two runs of FNV-1a from different starts: sixteen hex digits.
  const run = (start: number): string => {
    let h = start >>> 0;
    for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
  };
  return run(0x811c9dc5) + run(0x9747b28c);
}

/** What a part of a run was played on. */
export interface RunHeader {
  run: string;
  /** The commit of the code; `dirty` when the tree had changes that are in no commit. */
  commit: string;
  dirty: boolean;
  land: string;
  /** The hash of the land's nights as they were played — with a candidate's in place of the land's own. */
  nights: string;
  /** The hash of the whole content. */
  content: string;
  block: SeedBlock;
  /** The keys of the rows, `strategy@loadout`, in their order. */
  rows: string[];
}

/** One part: its header, which shard of how many it is, and its games row by row, in the order of their seeds. */
export interface ShardFile {
  header: RunHeader;
  shard: Shard;
  games: Record<string, GameRecord[]>;
}

/**
 * Puts the parts of a run together: every row's games in the order of their seeds. Refuses parts with
 * different headers, a shard that is missing or there twice, and parts cut differently.
 */
export function mergeShards(parts: readonly ShardFile[]): { header: RunHeader; games: Record<string, GameRecord[]> } {
  if (parts.length === 0) throw new Error('merge: no parts');
  const { header, shard: { n } } = parts[0];
  const want = JSON.stringify(header);
  const seen = new Set<number>();
  for (const p of parts) {
    if (JSON.stringify(p.header) !== want) throw new Error(`merge: shard ${p.shard.k} of ${p.shard.n} was played on something else: ${JSON.stringify(p.header)} against ${want}`);
    if (p.shard.n !== n) throw new Error(`merge: parts cut in ${p.shard.n} and in ${n}`);
    if (seen.has(p.shard.k)) throw new Error(`merge: shard ${p.shard.k} is there twice`);
    seen.add(p.shard.k);
  }
  for (let k = 0; k < n; k += 1) if (!seen.has(k)) throw new Error(`merge: shard ${k} of ${n} is missing`);
  const games: Record<string, GameRecord[]> = {};
  for (const key of header.rows) {
    const all = parts.flatMap((p) => p.games[key] ?? []).sort((a, b) => a.seed - b.seed);
    const seeds = seedsOf(header.block);
    if (all.length !== seeds.length || all.some((g, i) => g.seed !== seeds[i])) throw new Error(`merge: row ${key} does not hold the block's seeds`);
    games[key] = all;
  }
  return { header, games };
}
