/**
 * Plan 24: envelopes written from bots' games, to have something to read before people play — and a
 * reference of the format for the game: one file a segment, `<OUT>/<date>/<battleId>/<nn>.json`, as
 * the server keeps them.
 *
 *   RUN=replay-fixture npm run balance          two battles into balance/.out/replays
 *   OUT=…  ROW=reckless  SEED=7  LAND=greenford  LOADOUT=loan+unbreakable+army+masons  DIFFICULTY=normal
 *   RELOAD=4      the battle is saved on the morning of that day, loaded and played on (segment 4 is then missing)
 *   NICK=…
 *   SHAPE=ours    the envelopes in our recorder's shape; by default they are written as the game writes them
 *
 * The battle's id is made from what it is (land, row, seed, loadout), so a run writes over its own files.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import { contentPrint, recordGame, strategyOf } from '../src/balance';
import { createWorld } from '../src/sim';
import { contentOf } from './lib/replays';
import { loadoutOf, treeOf } from './lib/run';

/** A hex id of 128 bits from a text: four runs of FNV-1a. */
function idOf(text: string): string {
  let out = '';
  for (let k = 0; k < 4; k += 1) {
    let h = 0x811c9dc5 ^ (k * 0x9e3779b1);
    for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    out += (h >>> 0).toString(16).padStart(8, '0');
  }
  return out;
}

it('writes envelopes from bots\' games', () => {
  const out = process.env.OUT ?? 'balance/.out/replays';
  const difficulty = process.env.DIFFICULTY ?? 'normal';
  const land = process.env.LAND ?? 'greenford';
  const content = contentOf(difficulty);
  const world = createWorld(content, land);
  const loadout = loadoutOf().loadout ?? content.economy.defaultLoadout ?? { perks: [], mutations: [] };
  const plans = process.env.ROW !== undefined || process.env.SEED !== undefined
    ? [{ row: process.env.ROW ?? 'reckless', seed: Number(process.env.SEED ?? 1), reload: process.env.RELOAD ? Number(process.env.RELOAD) : undefined }]
    : [{ row: 'sensible', seed: 1, reload: undefined }, { row: 'reckless', seed: 2, reload: 4 }];
  const date = '2026-10-05';
  for (const plan of plans) {
    const name = `${land}/${plan.row}/${plan.seed}/${loadout.perks.join('+')}/${plan.reload ?? ''}/${process.env.SHAPE ?? ''}`;
    const battleId = idOf(name);
    const recorded = recordGame(world, strategyOf(plan.row), plan.seed, {
      loadout: { perks: [...loadout.perks], mutations: [...loadout.mutations] }, reloadOnDay: plan.reload,
      shape: process.env.SHAPE === 'ours' ? 'ours' : 'app',
      meta: {
        battleId, clientId: idOf(`bot/${plan.row}`), nick: process.env.NICK ?? `бот ${plan.row}`, commit: treeOf().commit, content: contentPrint(content),
        difficulty, startedAt: `${date}T10:00:00.000Z`, device: { w: 1280, h: 720, touch: false },
      },
    });
    // A bot neither pauses nor hurries: a few marks as the game writes them, for the reading of them to have something to read.
    if (process.env.SHAPE !== 'ours' && recorded.envelopes[1]) {
      recorded.envelopes[1].marks.push({ atMs: 4_000, kind: 'paused' }, { atMs: 16_500, kind: 'resumed' }, { atMs: 31_000, kind: 'speed', value: 2 }, { atMs: 52_000, kind: 'speed', value: 1 });
    }
    const dir = join(out, date, battleId);
    mkdirSync(dir, { recursive: true });
    let bytes = 0;
    for (const env of recorded.envelopes) {
      const text = JSON.stringify(env);
      bytes += text.length;
      writeFileSync(join(dir, `${String(env.segment).padStart(2, '0')}.json`), text);
    }
    console.log(`FIXTURE ${plan.row} seed ${plan.seed}: ${recorded.won ? 'won' : 'not won'}, ${recorded.envelopes.length} segments, ${(bytes / 1024).toFixed(0)} KB (largest ${(Math.max(...recorded.envelopes.map((e) => JSON.stringify(e).length)) / 1024).toFixed(0)} KB) -> ${dir}`);
  }
}, 3_600_000);
