/**
 * What of the roads a spot has within reach (plan 25). On a land of the march the road doubles back on
 * itself, and what a tower is worth is decided by where it stands: how much of the road lies within
 * its reach, on how many straight stretches of it, and whether a turn is near. A stretch is one
 * straight piece of a lane between two of its points; a piece two lanes share is one stretch.
 *
 * Reach is measured as a tower measures it: from the walls of the building, not from its middle.
 */
import { distToRect, footprintOf, type Vec, type World } from '../sim';

/** How finely the roads are walked when they are measured, in cells. */
const STEP = 0.05;
/** A stretch counts as reached when at least this much of it lies within reach. */
export const REACHED = 2;
/** Two towers stand on one piece of road when their reaches share more than this much of a stretch. */
export const SHARED = 0.5;

/** One straight piece of a road, and the part of it a spot has within reach: `from`..`to` along it, from its first end. */
export interface Stretch {
  /** The two ends of the piece, the same whichever lane it was read from. */
  id: string;
  a: Vec;
  b: Vec;
  from: number;
  to: number;
}

const key = (p: Vec): string => `${p.x},${p.y}`;

/** Every straight piece of the land's roads, each once, in the order the lanes give them. */
export function stretchesOf(world: World): { id: string; a: Vec; b: Vec }[] {
  const out = new Map<string, { id: string; a: Vec; b: Vec }>();
  for (const lane of world.land.lanes) {
    for (let i = 0; i + 1 < lane.points.length; i += 1) {
      const a = lane.points[i], b = lane.points[i + 1];
      // A piece walked by two lanes is walked the same way by both: they join and go on together.
      const id = `${key(a)}-${key(b)}`;
      if (!out.has(id)) out.set(id, { id, a, b });
    }
  }
  return [...out.values()];
}

/**
 * The stretches of which a spot has at least `REACHED` cells within `radius` of its walls, each with
 * the part it has. (The part is taken as one piece: a circle cuts a straight line once.)
 */
export function reachOf(world: World, spotId: string, radius: number): Stretch[] {
  const rect = footprintOf(world, spotId);
  if (!rect) throw new Error(`no such spot: ${spotId}`);
  const out: Stretch[] = [];
  for (const s of stretchesOf(world)) {
    const length = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    let from = Infinity, to = -Infinity;
    for (let d = 0; d <= length + 1e-9; d += STEP) {
      const k = length === 0 ? 0 : Math.min(1, d / length);
      if (distToRect({ x: s.a.x + (s.b.x - s.a.x) * k, y: s.a.y + (s.b.y - s.a.y) * k }, rect) <= radius + 1e-9) {
        from = Math.min(from, d);
        to = Math.max(to, d);
      }
    }
    if (to - from >= REACHED - 1e-9) out.push({ ...s, from, to });
  }
  return out;
}

/** How much road a spot has within `radius`, in cells: the same cell of road walked by two lanes counts once. */
export function roadWithin(world: World, spotId: string, radius: number): number {
  return reachOf(world, spotId, radius).reduce((sum, s) => sum + (s.to - s.from), 0);
}

/** Whether two reaches share a piece of road: more than `SHARED` cells of one stretch. */
export function sharesRoad(a: readonly Stretch[], b: readonly Stretch[]): boolean {
  return a.some((s) => b.some((t) => t.id === s.id && Math.min(s.to, t.to) - Math.max(s.from, t.from) > SHARED));
}

/** The turns of the roads — the points where a lane changes its direction — between `min` and `max` cells from a spot's walls. */
export function turnsNear(world: World, spotId: string, min: number, max: number): Vec[] {
  const rect = footprintOf(world, spotId);
  if (!rect) throw new Error(`no such spot: ${spotId}`);
  const seen = new Set<string>(), out: Vec[] = [];
  for (const lane of world.land.lanes) {
    for (const p of lane.points.slice(1, -1)) {
      const d = distToRect(p, rect);
      if (d < min || d > max || seen.has(key(p))) continue;
      seen.add(key(p));
      out.push(p);
    }
  }
  return out;
}

/** What a tower's variant has for its reach on a spot: the aura's radius or the shot's range, at level 1. */
function reachOfVariant(world: World, variantId: string): number {
  const v = world.content.buildings.tower.variants.find((x) => x.id === variantId);
  const r = v?.aura?.radius ?? v?.attack?.range;
  if (r === undefined) throw new Error(`a tower variant without a reach: ${variantId}`);
  return r;
}

/**
 * The towers of a land whose spots have parts of their own (plan 33), spot by spot — «as it was meant».
 * «Змеиная тропа»: tar inside the three turns, where the road goes round the spot; a catapult three
 * and a half cells outside a turn, where the nearest road to it is the one the tar slows; arrows by
 * the castle, under the ways of those that fly, and at the early place by the first straight.
 */
export const TOWER_ROLES: Readonly<Record<string, Record<string, 'tartower' | 'catapult' | 'arrowtower'>>> = {
  serpentine: {
    // In the order a row builds them: the chain of the second turn, where both roads come, and a
    // shooter by the castle; the chain of the first turn; the third turn's tar; then the rest.
    T4: 'tartower', T5: 'catapult', T8: 'arrowtower', T2: 'tartower', T3: 'catapult', T6: 'tartower', T9: 'arrowtower', T7: 'catapult', T1: 'arrowtower',
  },
};

/**
 * Which tower to put on which spot. A land with a table of its own (`TOWER_ROLES`) has that. Any other, by where the spot stands:
 *  - the tar tower where the road passes twice within its aura — two stretches or more — and no tar
 *    tower already chosen has the same piece of road: neither the slowing nor the burning adds up.
 *    The spots with the most road within the aura come first;
 *  - the catapult at a turn — a point where the road changes direction: one a turn, on the spot
 *    nearest to it of those left, within its range and beyond its least distance;
 *  - the arrow tower anywhere else.
 */
export function towerPlan(world: World): Record<string, 'tartower' | 'catapult' | 'arrowtower'> {
  if (Object.hasOwn(TOWER_ROLES, world.land.id)) return TOWER_ROLES[world.land.id];
  const towers = world.land.spots.filter((s) => s.kind === 'tower');
  const tar = reachOfVariant(world, 'tartower');
  const catapult = world.content.buildings.tower.variants.find((v) => v.id === 'catapult')?.attack;
  if (!catapult) throw new Error('no catapult in the game');
  const reach = new Map(towers.map((s) => [s.id, reachOf(world, s.id, tar)]));
  const length = (id: string): number => reach.get(id)!.reduce((sum, s) => sum + (s.to - s.from), 0);
  const twice = towers.filter((s) => reach.get(s.id)!.length >= 2)
    .map((s, i) => ({ id: s.id, i }))
    .sort((a, b) => length(b.id) - length(a.id) || a.i - b.i);
  const tars: string[] = [];
  for (const { id } of twice) {
    if (!tars.some((other) => sharesRoad(reach.get(id)!, reach.get(other)!))) tars.push(id);
  }
  const out: Record<string, 'tartower' | 'catapult' | 'arrowtower'> = {};
  for (const s of towers) out[s.id] = tars.includes(s.id) ? 'tartower' : 'arrowtower';
  const turns = new Map<string, Vec>();
  for (const lane of world.land.lanes) for (const p of lane.points.slice(1, -1)) turns.set(key(p), p);
  for (const turn of turns.values()) {
    let best: string | null = null, bestD = Infinity;
    for (const s of towers) {
      if (tars.includes(s.id)) continue;
      const d = distToRect(turn, footprintOf(world, s.id)!);
      if (d >= (catapult.minRange ?? 0) && d <= catapult.range && d < bestD) { best = s.id; bestD = d; }
    }
    if (best !== null) out[best] = 'catapult';
  }
  return out;
}
