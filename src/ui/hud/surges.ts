/**
 * The surges of a night: the enemies do not come evenly, they come in waves with a breath between.
 * The land's data says which they are (`comingSurges`). Where only the list of who is still to come
 * is at hand, it is grouped (`groupSpawns`): a pause of five seconds or more begins a new surge.
 */
import { surgesOf } from '../../content/lands/surges';
import { TICKS_PER_SECOND, nightSchedule, type GameState, type World } from '../../sim';

/** One enemy still to come: when, and through which gate. */
export interface Coming {
  atTick: number;
  gateId: string;
  enemy: string;
}

export interface SurgeGate {
  gateId: string;
  total: number;
  enemies: { enemy: string; count: number }[];
}

export interface Surge {
  /** The step its first enemy comes on, and the step of its last. */
  atTick: number;
  endTick: number;
  total: number;
  /** The gates it comes through, in the order they first send someone. */
  gates: SurgeGate[];
}

/** A pause this long between two enemies begins a new surge. */
export const SURGE_GAP_SEC = 5;

/** Groups the enemies still to come into surges, soonest first. */
export function groupSpawns(spawns: readonly Coming[], gapTicks: number = SURGE_GAP_SEC * TICKS_PER_SECOND): Surge[] {
  const sorted = [...spawns].sort((a, b) => a.atTick - b.atTick);
  const out: Surge[] = [];
  let last: Surge | null = null;
  for (const sp of sorted) {
    if (!last || sp.atTick - last.endTick >= gapTicks) {
      last = { atTick: sp.atTick, endTick: sp.atTick, total: 0, gates: [] };
      out.push(last);
    }
    last.endTick = sp.atTick;
    last.total += 1;
    let gate = last.gates.find((g) => g.gateId === sp.gateId);
    if (!gate) {
      gate = { gateId: sp.gateId, total: 0, enemies: [] };
      last.gates.push(gate);
    }
    gate.total += 1;
    const row = gate.enemies.find((e) => e.enemy === sp.enemy);
    if (row) row.count += 1;
    else gate.enemies.push({ enemy: sp.enemy, count: 1 });
  }
  return out;
}

/**
 * The surges of the night — the coming one by day, the one being played by night — as the land's
 * data has them after the battle's modifiers. Empty when the night's list is faulty.
 */
export function comingSurges(state: GameState, world: World): Surge[] {
  try {
    return surgesOf(nightSchedule(state, world)).map((s) => {
      const gates = s.gates.map((g) => ({ gateId: g.gateId, total: g.units.reduce((n, u) => n + u.count, 0), enemies: g.units.map((u) => ({ enemy: u.enemy, count: u.count })) }));
      const atTick = Math.round(s.atSec * TICKS_PER_SECOND);
      return { atTick, endTick: atTick, total: gates.reduce((n, g) => n + g.total, 0), gates };
    }).filter((s) => s.total > 0);
  } catch {
    return [];
  }
}

export interface SurgeStatus {
  /** The surge spoken of — the next to come, or the last when none is left — counted from 1, and how many the night has. */
  n: number;
  of: number;
  /** Steps till it comes; null when the last one has come. */
  inTicks: number | null;
  /** How much of the wait for it has passed, 0…1. */
  progress: number;
  next: Surge | null;
}

/** Where the night stands among its surges on a step; null for a night without any. */
export function surgeStatus(all: readonly Surge[], tick: number): SurgeStatus | null {
  if (all.length === 0) return null;
  const i = all.findIndex((s) => s.atTick > tick);
  if (i < 0) return { n: all.length, of: all.length, inTicks: null, progress: 1, next: null };
  const from = i > 0 ? all[i - 1].atTick : 0;
  const span = Math.max(1, all[i].atTick - from);
  return { n: i + 1, of: all.length, inTicks: all[i].atTick - tick, progress: Math.min(1, Math.max(0, (tick - from) / span)), next: all[i] };
}

/**
 * The night as a whole, for the scouts' report by day: one row for every gate the enemy comes
 * through, in the order of the land's gates, with each kind of enemy counted over all the surges —
 * the kinds in the order they first appear.
 */
export function nightSummary(all: readonly Surge[], gateOrder: readonly string[]): SurgeGate[] {
  const out: SurgeGate[] = [];
  for (const s of all) {
    for (const g of s.gates) {
      let row = out.find((r) => r.gateId === g.gateId);
      if (!row) {
        row = { gateId: g.gateId, total: 0, enemies: [] };
        out.push(row);
      }
      row.total += g.total;
      for (const e of g.enemies) {
        const kind = row.enemies.find((k) => k.enemy === e.enemy);
        if (kind) kind.count += e.count;
        else row.enemies.push({ enemy: e.enemy, count: e.count });
      }
    }
  }
  const place = (id: string): number => (gateOrder.indexOf(id) < 0 ? gateOrder.length : gateOrder.indexOf(id));
  return out.sort((a, b) => place(a.gateId) - place(b.gateId));
}

/**
 * The packs of the coming night that come because of something the player built (a deep mine brings
 * its own hounds): by gate and enemy. They are counted in the night's summary already; this tells
 * the player which of those he called himself.
 */
export function boundPacks(state: GameState, world: World): { gateId: string; enemy: string; count: number }[] {
  const out: { gateId: string; enemy: string; count: number }[] = [];
  for (const w of nightSchedule(state, world)) {
    if (!w.bound) continue;
    for (const u of w.units) {
      const row = out.find((r) => r.gateId === w.gateId && r.enemy === u.enemy);
      if (row) row.count += u.count;
      else out.push({ gateId: w.gateId, enemy: u.enemy, count: u.count });
    }
  }
  return out;
}
