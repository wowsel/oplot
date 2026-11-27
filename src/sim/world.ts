import { CASTLE_SPOT, type Content, type LaneDef, type LandDef, type Rect, type SpotDef, type Vec } from './defs';
import { distanceToPolyline, project, trackOf, type Track } from './geometry';
import { buildGrid, type Grid } from './grid';
import { landContent } from './tune';

/**
 * Everything about one battle that never changes while it is played: the game data, the land and
 * what is derived from them. Built once per battle; never saved.
 */
export interface World {
  content: Content;
  land: LandDef;
  grid: Grid;
  spots: ReadonlyMap<string, SpotDef>;
  /** By gate id. */
  lanes: ReadonlyMap<string, LaneInfo>;
  /** The ways of those that fly, by gate, where a lane has one of its own (`LaneDef.flight`). */
  flights: ReadonlyMap<string, LaneInfo>;
}

export interface LaneInfo {
  def: LaneDef;
  track: Track;
  /** Null for a lane without a wall. */
  wall: Rect | null;
  /** How far along the lane its wall stands; infinitely far for a lane without one, which nobody ever reaches. */
  wallAt: number;
  /**
   * Spots within reach of the lane and how far along the lane each lies, in the land's spot order.
   * The lane's own wall is not among them.
   */
  near: readonly { spotId: string; at: number }[];
}

export function createWorld(given: Content, landId: string): World {
  if (!Object.hasOwn(given.lands, landId)) throw new Error(`unknown land: ${landId}`);
  // The land's own strength first: everything below, and everybody who plays the land, reads the result.
  const content = landContent(given, landId);
  const land = content.lands[landId];
  const spots = new Map(land.spots.map((s) => [s.id, s]));
  const lanes = new Map<string, LaneInfo>();
  const flights = new Map<string, LaneInfo>();
  for (const def of land.lanes) {
    const track = trackOf(def.points);
    const wall = def.wallSpotId === undefined ? null : rectOf(spots.get(def.wallSpotId)!);
    const near = spotsWithin(land, def, content.combat.buildingReach)
      .map((s) => ({ spotId: s.id, at: project(track, centreOf(rectOf(s))).d }));
    lanes.set(def.gateId, { def, track, wall, wallAt: wall === null ? Infinity : project(track, centreOf(wall)).d, near });
    if (def.flight !== undefined) {
      const air = trackOf(def.flight);
      flights.set(def.gateId, { def, track: air, wall, wallAt: wall === null ? Infinity : project(air, centreOf(wall)).d, near: [] });
    }
  }
  return { content, land, grid: buildGrid(land), spots, lanes, flights };
}

/** The lane an enemy of this kind keeps to, having come through this gate: the way of those that fly for one that flies, where there is one. */
export function laneFor(world: World, gateId: string, kind: string): LaneInfo | undefined {
  return (world.content.units[kind]?.behaviour === 'flyer' ? world.flights.get(gateId) : undefined) ?? world.lanes.get(gateId);
}

const rectOf = (s: SpotDef): Rect => ({ x: s.x, y: s.y, w: s.w ?? 1, h: s.h ?? 1 });

/**
 * Spots whose footprint centre lies within `radius` cells of the lane, the boundary included, in the
 * land's spot order. The lane's own wall is not among them: it stands on the lane.
 */
export function spotsWithin(land: LandDef, lane: LaneDef, radius: number): SpotDef[] {
  return land.spots
    .filter((s) => s.id !== lane.wallSpotId)
    .filter((s) => distanceToPolyline(lane.points, centreOf(rectOf(s))) <= radius + 1e-9);
}

/** Cells taken by the building on a spot, or by the castle. Null for an id the land does not have. */
export function footprintOf(world: World, spotId: string): Rect | null {
  if (spotId === CASTLE_SPOT) return world.land.castle;
  const spot = world.spots.get(spotId);
  return spot ? { x: spot.x, y: spot.y, w: spot.w ?? 1, h: spot.h ?? 1 } : null;
}

/** Centre of a block of cells, in cell units. Cell (x, y) has its centre at (x + 0.5, y + 0.5). */
export const centreOf = (r: Rect): Vec => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export function cellsOf(r: Rect): Vec[] {
  const out: Vec[] = [];
  for (let y = r.y; y < r.y + r.h; y += 1) {
    for (let x = r.x; x < r.x + r.w; x += 1) out.push({ x, y });
  }
  return out;
}
