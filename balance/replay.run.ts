/**
 * Plan 24: the reading of a person's battle. Plays every segment of the battle in the simulation from
 * its own starting state, checks it against the digest it was sealed with, and writes what the bots'
 * runs write of a night, and more: purchases by day, kills by who did them, who fell where, where the
 * king stood.
 *
 *   RUN=replay FILE=~/oplot-replays/2026-10-05/<battleId> npm run balance   a battle's directory (its files under other dates come too), or one file
 *   RUN=replay FILE=3fa94c1e npm run balance     a battle by its id or the first characters of it, looked for under DIR (~/oplot-replays by default)
 *   OUT=balance/.out/replay.md      the report goes there (and its JSON beside it) instead of the screen
 *   BOTS=60                         play the bots' rows for the battle's land and loadout now and store them (balance/rows)
 *   ROWS=reckless,steady,sensible   which rows (these by default)
 *   IDS=1                           ids as they are, without the game's names
 *
 * Both shapes of the record are read: the game's (src/app/replays.ts there) and our recorder's.
 * A segment that does not play out to its digest is refused and named with the commit it was recorded
 * on: check that commit out in a worktree and read the battle there. The others are read. A segment
 * that came without its journal (a page that went away, a journal too long) is named as absent.
 */
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { battleMarkdown } from '../src/balance';
import { TEXTS, battlesOf, botRowsFor, read } from './lib/replays';

it('reads a battle', () => {
  const path = process.env.FILE;
  if (!path) throw new Error('FILE=<a segment, a battle\'s directory or a battle\'s id> is wanted');
  const { battles, skipped } = battlesOf(path);
  if (battles.length === 0) throw new Error(`no replay in ${path}${skipped.length ? `: ${skipped.join('; ')}` : ''}`);
  const texts: string[] = [], data: unknown[] = [];
  for (const envelopes of battles) {
    const reading = read(envelopes);
    const bots = botRowsFor(reading, Number(process.env.BOTS ?? 0));
    texts.push(battleMarkdown(reading, bots, process.env.IDS === '1' ? undefined : TEXTS));
    data.push({ ...reading, bots });
  }
  if (skipped.length) texts.push(`> Пропущено: ${skipped.join('; ')}`);
  const text = texts.join('\n\n---\n\n');
  const out = process.env.OUT;
  if (out) {
    writeFileSync(out, text + '\n');
    writeFileSync(out.replace(/\.md$/, '') + '.report.json', JSON.stringify(data.length === 1 ? data[0] : data, null, 1));
    console.log(`REPLAY ${battles.length} battle(s) -> ${out}`);
  } else console.log(text);
}, 3_600_000);
