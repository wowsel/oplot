import { transformSchedule } from './mods/hooks';
import type { NightSchedule } from './mods/types';
import { leftAt, pointAt } from './geometry';
import { isBlocked } from './grid';
import type { GameState, Spawn } from './state';
import { TICKS_PER_SECOND } from './time';
import type { World } from './world';

/**
 * What comes on the night that follows the current day, after every modifier has changed it.
 * By night its times are those the groups really come at: the early call's pull is taken off them,
 * so that a group still to come is `atSec − state.tick / 30` seconds away. A group that has already
 * come keeps the same shift and may show a time before the one it came at, even below zero.
 */
export function nightSchedule(state: GameState, world: World): NightSchedule {
  const schedule = transformSchedule(state, world, world.land.nights[state.day - 1] ?? []);
  const pulled = state.phase === 'night' ? (state.pulledTicks ?? 0) : 0;
  return pulled === 0 ? schedule : schedule.map((w) => ({ ...w, atSec: w.atSec - pulled / TICKS_PER_SECOND }));
}

/** What the scouts report for the coming night: how many of each enemy through each gate. */
export function scout(state: GameState, world: World): { gateId: string; enemy: string; count: number }[] {
  const out: { gateId: string; enemy: string; count: number }[] = [];
  for (const w of nightSchedule(state, world)) {
    for (const u of w.units) {
      const row = out.find((r) => r.gateId === w.gateId && r.enemy === u.enemy);
      if (row) row.count += u.count;
      else out.push({ gateId: w.gateId, enemy: u.enemy, count: u.count });
    }
  }
  return out;
}

/** How many enemies of a group come through a gate abreast: the land's pack, or one where the gate is too narrow for it. */
function abreast(world: World, gateId: string): number {
  const { packRow, packSpread, packJitter } = world.content.combat;
  const lane = world.lanes.get(gateId)!;
  const at = pointAt(lane.track, 0), left = leftAt(lane.track, 0);
  const side = ((packRow - 1) / 2) * packSpread + packJitter;
  const shut = (k: number): boolean => isBlocked(world.grid, Math.floor(at.x + left.x * k), Math.floor(at.y + left.y * k));
  return packRow > 1 && (shut(side) || shut(-side)) ? 1 : Math.max(1, packRow);
}

/** A small shift of an enemy's place in its row, the same every time: a pack is not a parade. */
const jitter = (n: number): number => (((n * 37 + 11) % 7) / 3 - 1);

/**
 * Every enemy of the night, one entry each, soonest first. The enemies of one group come as a pack:
 * row after row at a short gap, those of a row on the same step, abreast across the lane, each with
 * its own place to one side of the middle. A schedule that names a gate or an enemy the game does not have, a time or a count
 * that is not a sensible number, or more enemies than the game is built for, is a fault of the land's data or of a modifier: it is refused here,
 * before the night begins, instead of breaking the night halfway.
 */
export function spawnsOf(world: World, schedule: NightSchedule): Spawn[] {
  const { spawnGapSec: gap, maxNightEnemies, maxNightSec } = world.content.combat;
  const out: Spawn[] = [];
  // Groups that come by one gate at one moment fill common rows, one after another in the schedule's
  // order: a pack added to a group's gate and time does not stand on that group's places.
  const moment = (w: NightSchedule[number]): string => `${w.gateId}@${w.atSec}`;
  const totals = new Map<string, number>(), filled = new Map<string, number>();
  for (const w of schedule) totals.set(moment(w), (totals.get(moment(w)) ?? 0) + w.units.reduce((sum, u) => sum + u.count, 0));
  for (const w of schedule) {
    if (!world.land.lanes.some((l) => l.gateId === w.gateId)) throw new Error(`night schedule: unknown gate ${w.gateId}`);
    if (!(w.atSec >= 0 && w.atSec <= maxNightSec)) throw new Error(`night schedule: bad time ${w.atSec}`);
    for (const u of w.units) {
      if (world.content.units[u.enemy]?.side !== 'enemy') throw new Error(`night schedule: unknown enemy ${u.enemy}`);
      if (!Number.isInteger(u.count) || u.count < 0) throw new Error(`night schedule: bad count ${u.count} of ${u.enemy}`);
    }
    // The enemies of a group fill its rows kind by kind.
    const { packSpread, packJitter, laneScatter } = world.content.combat;
    const perRow = abreast(world, w.gateId);
    const total = totals.get(moment(w))!;
    let n = filled.get(moment(w)) ?? 0;
    for (const u of w.units) {
      for (let i = 0; i < u.count; i += 1, n += 1) {
        const row = Math.floor(n / perRow);
        const inRow = Math.min(perRow, total - row * perRow);
        const place = perRow === 1 ? 0 : ((n % perRow) - (inRow - 1) / 2) * packSpread + jitter(n) * packJitter;
        const offset = Math.max(-laneScatter, Math.min(laneScatter, place));
        out.push({ atTick: Math.round((w.atSec + row * gap) * TICKS_PER_SECOND), gateId: w.gateId, enemy: u.enemy, offset });
      }
    }
    filled.set(moment(w), n);
  }
  if (out.length > maxNightEnemies) throw new Error(`night schedule: ${out.length} enemies, at most ${maxNightEnemies}`);
  // A stable sort keeps the schedule's own order among enemies due on the same step.
  return out.sort((a, b) => a.atTick - b.atTick);
}
