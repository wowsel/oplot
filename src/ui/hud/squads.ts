/** The squads on the field, in the order of the panel. Plain questions to the game; no markup. */
import { scout, squadReport, type GameState, type SquadReport, type World } from '../../sim';

export interface SquadBadge {
  /** Spot id of the barracks. */
  spotId: string;
  report: SquadReport;
}

/** One badge per barracks that has a squad, in the order of the land's spots. */
export function squadBadges(state: GameState, world: World): SquadBadge[] {
  const out: SquadBadge[] = [];
  for (const spot of world.land.spots) {
    if (!Object.hasOwn(state.squads, spot.id)) continue;
    const report = squadReport(state, world, spot.id);
    if (report) out.push({ spotId: spot.id, report });
  }
  return out;
}

/** What a tap on a badge makes of the choice: one squad at a time; a second tap lets it go; "all" likewise. */
export function pick(selection: readonly string[], which: string | 'all', all: readonly string[]): string[] {
  if (which === 'all') return selection.length === all.length && all.length > 0 ? [] : [...all];
  if (!all.includes(which)) return [...selection].filter((id) => all.includes(id));
  return selection.length === 1 && selection[0] === which ? [] : [which];
}

export interface ScoutGate {
  gateId: string;
  total: number;
  enemies: { enemy: string; count: number }[];
}

/** Who comes tonight, gate by gate, in the order of the land's gates. */
export function scoutByGate(state: GameState, world: World): ScoutGate[] {
  const rows = scout(state, world);
  const out: ScoutGate[] = [];
  for (const gate of world.land.gates) {
    const enemies = rows.filter((r) => r.gateId === gate.id && r.count > 0).map((r) => ({ enemy: r.enemy, count: r.count }));
    if (enemies.length > 0) out.push({ gateId: gate.id, total: enemies.reduce((n, e) => n + e.count, 0), enemies });
  }
  return out;
}
