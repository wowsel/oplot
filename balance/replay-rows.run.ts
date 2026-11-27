/**
 * Plan 24: the bots' rows a person's battle is set beside in the verdict of `RUN=replay` — played for a
 * land, a difficulty and a loadout, and stored in balance/rows with the commit they were played on.
 *
 *   RUN=replay-rows LOADOUT=loan+unbreakable+army+masons npm run balance
 *   LAND=greenford  DIFFICULTY=normal  SEEDS=200
 *   ROWS=reckless+infiltrators+knights,steady,sensible   rows, with probes if the loadout opens third variants (src/balance/probes.ts)
 *
 * The tree must be clean: the file names the commit.
 */
import { it } from 'vitest';
import { contentOf, playRows, rowNames, rowsFile } from './lib/replays';
import { loadoutOf } from './lib/run';

it('plays and stores the bots\' rows', () => {
  const difficulty = process.env.DIFFICULTY ?? 'normal';
  const loadout = loadoutOf().loadout ?? contentOf(difficulty).economy.defaultLoadout ?? { perks: [], mutations: [] };
  const of = { landId: process.env.LAND ?? 'greenford', difficulty, loadout: { perks: [...loadout.perks], mutations: [...loadout.mutations] } };
  const rows = playRows(of, Number(process.env.SEEDS ?? 200), rowNames());
  console.log(`ROWS ${rowsFile(of)} ${rows.commit}: ${Object.entries(rows.rows).map(([name, r]) => `${name} ${(r.won * 100).toFixed(1)}%`).join(', ')}`);
}, 7_200_000);
