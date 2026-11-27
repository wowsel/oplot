/**
 * Plan 24: one table over every battle of a directory — when, who, on what screen, land, loadout,
 * result, score, the king's falls, the first night that cost anything, loads, commit. A battle is
 * gathered from wherever its files lie under the directory: one that went past midnight lies under two dates.
 *
 *   RUN=replays npm run balance                   ~/oplot-replays
 *   RUN=replays DIR=<a directory> npm run balance
 *   OUT=balance/.out/replays.md    the table goes there (and its JSON beside it) instead of the screen
 *   IDS=1                          ids as they are, without the game's names
 */
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { battlesTable } from '../src/balance';
import { TEXTS, battlesIn, read, replaysRoot } from './lib/replays';

it('reads the battles of a directory', () => {
  const { battles, skipped } = battlesIn(replaysRoot());
  const readings = battles.map((envelopes) => read(envelopes));
  const text = [`Партий: ${readings.length}`, '', battlesTable(readings, process.env.IDS === '1' ? undefined : TEXTS), ...(skipped.length ? ['', `Пропущено: ${skipped.join('; ')}`] : [])].join('\n');
  const out = process.env.OUT;
  if (out) {
    writeFileSync(out, text + '\n');
    writeFileSync(out.replace(/\.md$/, '') + '.report.json', JSON.stringify(readings.map(({ days: _days, nights, ...rest }) => ({ ...rest, nights: nights.map((n) => n.record) })), null, 1));
    console.log(`REPLAYS ${readings.length} battle(s) -> ${out}`);
  } else console.log(text);
}, 3_600_000);
