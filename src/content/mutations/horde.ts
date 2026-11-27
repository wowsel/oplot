/**
 * «Орда». Every group of the night is 1.4 times as many, rounded the ordinary way: a lone ram or
 * armoured raider stays alone. The chief and the brute are left as they are. The packs a deep mine
 * draws are in the schedule by the time a mutation sees it, and grow with the rest.
 *
 * A night never grows past what the game is built for (`maxNightEnemies`): what would go over is
 * taken back, one enemy at a time, from the groups that grew — the last of the night first — and no
 * group is left smaller than it was.
 */
import type { ModDef, NightSchedule } from '../../sim/mods/types';
import { BOSSES } from './enemies';

export const HORDE = { mul: 1.4 } as const;

const total = (counts: readonly (readonly number[])[]): number => counts.reduce((sum, row) => sum + row.reduce((a, b) => a + b, 0), 0);

/** The schedule with every group grown, held to `cap` enemies in all. */
export function hordeOf(schedule: NightSchedule, cap: number): NightSchedule {
  const was = schedule.map((w) => w.units.map((u) => u.count));
  const now = schedule.map((w) => w.units.map((u) => (BOSSES.includes(u.enemy) ? u.count : Math.round(u.count * HORDE.mul))));
  let over = total(now) - cap;
  while (over > 0) {
    let took = false;
    for (let i = now.length - 1; i >= 0 && over > 0; i -= 1) {
      for (let j = now[i].length - 1; j >= 0 && over > 0; j -= 1) {
        if (now[i][j] <= was[i][j]) continue;
        now[i][j] -= 1;
        over -= 1;
        took = true;
      }
    }
    // Nothing left to take back: the night was over the limit before the horde came, and is refused as ever.
    if (!took) break;
  }
  return schedule.map((w, i) => ({ ...w, units: w.units.map((u, j) => ({ ...u, count: now[i][j] })) }));
}

export const HORDE_MUTATION: ModDef = {
  id: 'horde',
  kind: 'mutation',
  scorePct: 50,
  transformSchedule: ({ world }, schedule) => hordeOf(schedule, world.content.combat.maxNightEnemies),
};
