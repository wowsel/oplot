/** What the runs that read replays share: finding the files, the game's content, the bots' stored rows. */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { LIMITS, botRow, contentPrint, playGame, readBattle, strategyOf, type BattleReading, type BotRows, type ReplayEnvelope } from '../../src/balance';
import { CONTENT, STR } from '../../src/content';
import { createWorld, type Content, type Loadout } from '../../src/sim';
import { treeOf } from './run';

/** The game's texts, for the report to name things as the player sees them. */
export const TEXTS = STR;

/**
 * The game's content for what an envelope or a run calls its difficulty. The game has one level a land
 * since plan 34, and the word is always 'normal'; a battle of «Тяжёлая» or «Кошмар» cannot be played
 * any more, and a run asked for one says so. The land's own strength is laid over where its world is made.
 */
export const contentOf = (difficulty: string): Content => {
  if (difficulty !== 'normal') throw new Error(`level removed: «${difficulty}» — the game has one level a land (plan 34)`);
  return CONTENT;
};

/** Where the receiver keeps what it is sent: `<root>/<date of arrival>/<battleId>/<nn>.json`. */
export const replaysRoot = (): string => process.env.DIR ?? join(homedir(), 'oplot-replays');

/** Every `.json` under a path, a file or a directory, in the order of their names; our own reports are left out. */
export function jsonFiles(path: string): string[] {
  if (!existsSync(path)) throw new Error(`no such file or directory: ${path}`);
  if (statSync(path).isFile()) return [path];
  return readdirSync(path).sort().flatMap((name) => {
    const full = join(path, name);
    return statSync(full).isDirectory() ? jsonFiles(full) : name.endsWith('.json') && !name.endsWith('.report.json') ? [full] : [];
  });
}

type Filed = ReplayEnvelope & { file: string };

/**
 * The envelopes of the files, by battle — wherever under the path a battle's files lie: a battle that
 * went past midnight lies under two dates. A file that is not an envelope is named and left out.
 */
export function battlesIn(path: string | readonly string[]): { battles: Filed[][]; skipped: string[] } {
  const byBattle = new Map<string, Filed[]>();
  const skipped: string[] = [];
  for (const file of [path].flat().flatMap((p) => jsonFiles(p))) {
    try {
      const env = JSON.parse(readFileSync(file, 'utf8')) as ReplayEnvelope;
      const journal = env.log === null || (typeof env.log === 'object' && typeof env.log.base === 'object');
      if (env.v !== 1 || typeof env.battleId !== 'string' || typeof env.segment !== 'number' || !journal) { skipped.push(`${file}: not a replay envelope of version 1`); continue; }
      const list = byBattle.get(env.battleId) ?? [];
      list.push({ ...env, file });
      byBattle.set(env.battleId, list);
    } catch (error) {
      skipped.push(`${file}: ${(error as Error).message}`);
    }
  }
  return { battles: [...byBattle.values()], skipped };
}

const HEX = /^[0-9a-f]{8,32}$/;

/**
 * The battles a word names: a file, a directory, or a battle's id — whole or its first characters, eight
 * at least — looked for under the receiver's root. A battle's own directory brings the battle's files
 * under the other dates with it.
 */
export function battlesOf(word: string, root = replaysRoot()): { battles: Filed[][]; skipped: string[] } {
  if (existsSync(word)) {
    const id = basename(word);
    const dates = dirname(dirname(word));
    if (statSync(word).isDirectory() && /^[0-9a-f]{32}$/.test(id) && existsSync(dates)) {
      const all = readdirSync(dates).sort().map((date) => join(dates, date, id)).filter((dir) => existsSync(dir) && statSync(dir).isDirectory());
      return battlesIn(all);
    }
    return battlesIn(word);
  }
  if (!HEX.test(word)) throw new Error(`no such file or directory, and not a battle's id (8 to 32 hex characters): ${word}`);
  if (!existsSync(root)) throw new Error(`no such directory to look for the battle ${word} in: ${root} (DIR=<the directory of the replays>)`);
  const found = battlesIn(root);
  const battles = found.battles.filter((b) => b[0].battleId.startsWith(word));
  if (battles.length === 0) throw new Error(`no battle ${word} under ${root}`);
  return { battles, skipped: [] };
}

export const read = (envelopes: readonly (ReplayEnvelope & { file?: string })[]): BattleReading => readBattle(envelopes, CONTENT, contentPrint);

/** The bots' rows are kept with the code: small files, one for a land and a loadout; the word `normal` in a file's name is what is left of the levels. */
const ROWS_DIR = 'balance/rows';
export interface RowsOf { landId: string; difficulty: string; loadout: Loadout }
export const rowsFile = (of: RowsOf): string =>
  join(ROWS_DIR, `${of.landId}__${of.difficulty}__${[...of.loadout.perks, ...of.loadout.mutations].sort().join('+') || 'none'}.json`);

/** The bots' rows stored for a land, a difficulty and a loadout; null when there are none. */
export function storedRows(of: RowsOf): BotRows | null {
  const file = rowsFile(of);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as BotRows : null;
}

/** Plays the rows on seeds 1…`seeds` and stores them, with the commit they were played on. */
export function playRows(of: RowsOf, seeds: number, names: readonly string[]): BotRows {
  const tree = treeOf();
  if (tree.dirty && process.env.DIRTY !== '1') throw new Error('the tree has changes in no commit: the stored rows would name a commit they were not played on (DIRTY=1 to play all the same)');
  const world = createWorld(contentOf(of.difficulty), of.landId);
  const rows: BotRows['rows'] = {};
  for (const name of names) {
    rows[name] = botRow(Array.from({ length: seeds }, (_, i) => playGame(world, strategyOf(name), i + 1, { ...LIMITS, loadout: of.loadout })));
  }
  const out: BotRows = { commit: tree.commit + (tree.dirty ? '+dirty' : ''), seeds, rows };
  mkdirSync(ROWS_DIR, { recursive: true });
  writeFileSync(rowsFile(of), JSON.stringify(out, null, 1) + '\n');
  return out;
}

export const rowNames = (): string[] => (process.env.ROWS ?? 'reckless,steady,sensible').split(',').map((x) => x.trim()).filter(Boolean);

/** The rows a battle is set beside: stored, or with `seeds` played now and stored. */
export const botRowsFor = (r: BattleReading, seeds: number): BotRows | null => (seeds > 0 ? playRows(r, seeds, rowNames()) : storedRows(r));
