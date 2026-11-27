import type { LaneDef } from './defs';
import { project } from './geometry';
import { centreOf, footprintOf, spotsWithin, type World } from './world';

/** The gate whose lane passes nearest to the middle of a spot. */
export function gateOfSpot(world: World, spotId: string): string {
  const rect = footprintOf(world, spotId);
  if (!rect) throw new Error(`gateOfSpot: no spot ${spotId}`);
  const at = centreOf(rect);
  let best = world.land.gates[0].id, bestD = Infinity;
  for (const [gateId, lane] of world.lanes) {
    const d = project(lane.track, at).distance;
    if (d < bestD) { best = gateId; bestD = d; }
  }
  return best;
}

/**
 * Spots that enemies walking a lane can reach without leaving it: those whose footprint centre lies
 * within `radius` cells of the lane, the boundary included. The lane's own wall is not listed: it
 * stands on the lane. Returned in the land's spot order.
 */
export function spotsNearLane(world: World, lane: LaneDef, radius: number): string[] {
  return spotsWithin(world.land, lane, radius).map((s) => s.id);
}
