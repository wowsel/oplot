/**
 * A night is a few surges at fixed times. In a surge every gate that takes part sends its pack at
 * the same moment; between two surges there is a breather. In the land's data a surge is the groups
 * that share one `atSec` — one group a gate, the pack's kinds in the order they come out.
 */
import type { NightSchedule, SubwaveDef } from '../../sim/mods/types';

/** The letters a night is written with. */
const KINDS: Readonly<Record<string, string>> = { m: 'marauder', h: 'hound', a: 'armored', r: 'ram', c: 'chief', b: 'brute', f: 'bat' };

/**
 * A night from its short record: surges apart by `;`, each `seconds: pack | pack`, a pack being a
 * gate's letter and what comes through it — `0: W m4 h2 | E m4; 22: W m6 | E a2 m3`.
 * `gates` gives the gate ids by their letters.
 */
export function night(record: string, gates: Readonly<Record<string, string>>): SubwaveDef[] {
  const out: SubwaveDef[] = [];
  for (const part of record.split(';')) {
    const [time, packs] = part.split(':');
    const atSec = Number(time);
    if (!Number.isFinite(atSec) || packs === undefined) throw new Error(`night record: bad surge "${part}"`);
    for (const pack of packs.split('|')) {
      const [gate, ...units] = pack.trim().split(/\s+/);
      const gateId = gates[gate];
      if (gateId === undefined || units.length === 0) throw new Error(`night record: bad pack "${pack}"`);
      out.push({
        atSec,
        gateId,
        units: units.map((u) => {
          const enemy = KINDS[u[0]], count = Number(u.slice(1));
          if (enemy === undefined || !Number.isInteger(count) || count < 1) throw new Error(`night record: bad group "${u}"`);
          return { enemy, count };
        }),
      });
    }
  }
  return out;
}

/** One surge of a night, as a screen shows it before and during the night. */
export interface Surge {
  /** From 1. */
  index: number;
  /** Surges in the night. */
  of: number;
  /** Seconds from the start of the night. */
  atSec: number;
  /** What comes through each gate that takes part, the gates in the schedule's order. */
  gates: { gateId: string; units: { enemy: string; count: number }[] }[];
}

/**
 * The surges of a night's schedule, the earliest first: its groups gathered by the moment they come.
 * Give it `nightSchedule(state, world)` — the coming night as the battle's mods leave it.
 */
export function surgesOf(schedule: NightSchedule): Surge[] {
  const times = [...new Set(schedule.map((w) => w.atSec))].sort((a, b) => a - b);
  return times.map((atSec, i) => {
    const gates: Surge['gates'] = [];
    for (const w of schedule) {
      if (w.atSec !== atSec) continue;
      let gate = gates.find((g) => g.gateId === w.gateId);
      if (!gate) { gate = { gateId: w.gateId, units: [] }; gates.push(gate); }
      for (const u of w.units) {
        const same = gate.units.find((x) => x.enemy === u.enemy);
        if (same) same.count += u.count;
        else gate.units.push({ enemy: u.enemy, count: u.count });
      }
    }
    return { index: i + 1, of: times.length, atSec, gates };
  });
}

/** Nights of a land from their short records, by the night's number from 1: for a tune, a run or a test that writes some nights anew. */
export const written = (gates: Readonly<Record<string, string>>, nights: Readonly<Record<number, string>>): Record<number, NightSchedule> =>
  Object.fromEntries(Object.entries(nights).map(([n, record]) => [n, night(record, gates)]));
