/**
 * How strong a night is, in marauders: every enemy counts as the root of its health times the damage
 * it deals a second, against a marauder's. A crude measure — it knows nothing of armour, speed or
 * siege — good for one thing: saying by how much a night was made harder or easier.
 */
import type { Content, NightSchedule } from '../sim';

/** One enemy in marauders. */
export function weightOf(content: Content, kind: string): number {
  const of = (id: string): number => {
    const u = content.units[id];
    if (!u?.attack) return 0;
    return Math.sqrt(u.hp * (u.attack.damage / u.attack.intervalSec));
  };
  const marauder = of('marauder');
  return marauder > 0 ? of(kind) / marauder : 0;
}

export interface NightStrength {
  /** In marauders: the whole night, and gate by gate. */
  total: number;
  byGate: Record<string, number>;
  /** How many of each kind come, gate by gate. */
  counts: Record<string, Record<string, number>>;
}

export function strengthOf(content: Content, night: NightSchedule): NightStrength {
  const out: NightStrength = { total: 0, byGate: {}, counts: {} };
  for (const wave of night) {
    for (const u of wave.units) {
      const w = weightOf(content, u.enemy) * u.count;
      out.total += w;
      out.byGate[wave.gateId] = (out.byGate[wave.gateId] ?? 0) + w;
      const gate = (out.counts[wave.gateId] ??= {});
      gate[u.enemy] = (gate[u.enemy] ?? 0) + u.count;
    }
  }
  return out;
}
