/**
 * A road that opens tonight: a gate through which enemies come this night and came on no night
 * before it, by the land's own nights. And whether anything the player has built can shoot at the
 * stretch of it that is its own — the part that does not run along a road already known. Plain
 * functions of the game's data: tested without a browser.
 */
import { buildingAttack, footprintOf, isStanding, scout, type GameState, type Vec, type World } from '../../sim';

export interface NewRoad {
  gateId: string;
  /** Some standing building of the player's reaches the road's own stretch with its shots. */
  reached: boolean;
}

/** The points of a lane, half a cell apart, as centres of cells. */
function along(points: readonly Vec[]): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = points[i], b = points[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2));
    for (let k = 0; k < n; k += 1) out.push({ x: a.x + ((b.x - a.x) * k) / n + 0.5, y: a.y + ((b.y - a.y) * k) / n + 0.5 });
  }
  const last = points[points.length - 1];
  if (last) out.push({ x: last.x + 0.5, y: last.y + 0.5 });
  return out;
}

/** A point of a new road is its own when no road known before runs this near. */
const APART = 1.5;

/** The roads that open on the night of the day the battle is in; none on the first day, when every road is new. */
export function newRoads(state: GameState, world: World): NewRoad[] {
  if (state.day <= 1) return [];
  const tonight = [...new Set(scout(state, world).map((r) => r.gateId))];
  const before = new Set<string>();
  for (const night of world.land.nights.slice(0, state.day - 1)) for (const w of night) before.add(w.gateId);
  const fresh = tonight.filter((id) => !before.has(id));
  if (fresh.length === 0) return [];
  const known = world.land.lanes.filter((l) => before.has(l.gateId)).flatMap((l) => along(l.points));
  // What shoots: every standing building with a shot of its own, from its middle as far as it carries.
  const guns: { x: number; y: number; range: number }[] = [];
  for (const b of Object.values(state.buildings)) {
    if (!isStanding(b)) continue;
    const attack = buildingAttack(state, world, b);
    const at = footprintOf(world, b.spotId);
    if (attack && at) guns.push({ x: at.x + at.w / 2, y: at.y + at.h / 2, range: attack.range });
  }
  return fresh.map((gateId) => {
    const lane = world.land.lanes.find((l) => l.gateId === gateId);
    const own = lane ? along(lane.points).filter((p) => known.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > APART)) : [];
    // A road with no stretch of its own is the known road: what guards that guards this.
    const reached = own.length === 0 || own.some((p) => guns.some((g) => Math.hypot(p.x - g.x, p.y - g.y) <= g.range));
    return { gateId, reached };
  });
}

export interface FlightTonight {
  gateId: string;
  /** Those that fly through this gate tonight, by kind. */
  flyers: { enemy: string; count: number }[];
}

/**
 * The gates through which those that fly come tonight on a way of their own (`LaneDef.flight`): not
 * along the road but straight to the castle. `first` — no night before this one had any on this land.
 */
export function flightsTonight(state: GameState, world: World): { flights: FlightTonight[]; first: boolean } {
  const units = world.content.units;
  const flies = (enemy: string): boolean => units[enemy]?.behaviour === 'flyer';
  const flights: FlightTonight[] = [];
  for (const row of scout(state, world)) {
    if (!flies(row.enemy) || !world.flights.has(row.gateId)) continue;
    const g = flights.find((f) => f.gateId === row.gateId);
    if (g) g.flyers.push({ enemy: row.enemy, count: row.count });
    else flights.push({ gateId: row.gateId, flyers: [{ enemy: row.enemy, count: row.count }] });
  }
  const before = world.land.nights.slice(0, Math.max(0, state.day - 1)).some((night) => night.some((w) => world.flights.has(w.gateId) && w.units.some((u) => flies(u.enemy))));
  return { flights, first: flights.length > 0 && !before };
}
