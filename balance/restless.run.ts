/**
 * The restless of a person's battle: for every segment of a replay, by day (the morning) and by night
 * apart — which soldiers walked with nothing to walk for, how far, how many times they turned back,
 * and what stood at their places (src/balance/restless.ts).
 *
 *   RUN=restless FILE=~/oplot-replays/2026-10-07/<battleId> npm run balance -- --silent=false
 *   TOP=6   how many soldiers of a stretch are named
 *
 * A segment is played on the sim of this checkout: one recorded on another commit is refused by its
 * digest and named — read it on a checkout of that commit.
 */
import { it } from 'vitest';
import { restSum, unpackLog, watchRest, type RestWatch } from '../src/balance';
import { replay, type Phase } from '../src/sim';
import { battlesOf, contentOf } from './lib/replays';

const TOP = Number(process.env.TOP ?? 6);
const f = (x: number): string => x.toFixed(1);

it('reads the restless of a battle', () => {
  const path = process.env.FILE;
  if (!path) throw new Error('FILE=<a segment, a battle\'s directory or a battle\'s id> is wanted');
  const out: string[] = [];
  for (const envelopes of battlesOf(path).battles) {
    out.push(`battle ${envelopes[0].battleId} ${envelopes[0].landId} commit ${envelopes[0].commit}`);
    for (const env of [...envelopes].sort((a, b) => a.segment - b.segment)) {
      if (!env.log || env.difficulty !== 'normal') continue;
      const watches = new Map<Phase, RestWatch>();
      let day = 0;
      try {
        replay(contentOf(env.difficulty), unpackLog(env.log), {
          afterStep(state, world) {
            if (state.phase !== 'day' && state.phase !== 'night') return;
            day = state.day;
            let w = watches.get(state.phase);
            if (!w) { w = watchRest(world); watches.set(state.phase, w); }
            w.step(state);
          },
        });
      } catch (error) {
        out.push(`segment ${env.segment}: ${(error as Error).message}`);
      }
      for (const [phase, w] of watches) {
        const rows = w.rows(), sum = restSum(rows);
        out.push(`segment ${env.segment} day ${day} ${phase}: ${sum.soldiers} soldiers, ${f(sum.sec / Math.max(1, sum.soldiers))} s each, walked ${f(sum.walked)} cells, after arriving ${f(sum.walkedArrived)}, reversals ${sum.reversals}`);
        for (const r of rows.slice(0, TOP)) {
          if (r.reversals === 0) break;
          out.push(`    ${r.squad}#${r.slot} ${r.kind}: ${f(r.sec)} s, walked ${f(r.walkedArrived)} after arriving, ${r.reversals} reversals; at his place: ${Object.entries(r.at).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${f(v)} s`).join(', ') || '—'}`);
        }
      }
    }
  }
  console.log(out.join('\n'));
}, 3_600_000);
