/**
 * What a tower spot of a land of the march is good for, read from where it stands: how much of the
 * road goes round it, how far the road is, whether the way of those that fly passes over it by the
 * castle. A spot takes any tower; this is a word of advice on its card, not a rule. Nothing here
 * names a spot: another land of the same kind gets its own answers.
 */
import type { Vec, World } from '../../sim';

export type PlaceRole = 'tar' | 'catapult' | 'arrows' | 'road';

/** A spot with this many cells of road within a tar tower's reach is inside a turn. */
const TURN_CELLS = 8;
/** The reach of tar from a spot's middle, where the land does not say: its radius and half a wall. */
const TAR_REACH = 3;

function toSegment(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/** The road of the land as points a quarter of a cell apart, each stretch once. */
function roadPoints(world: World): Vec[] {
  const pts: Vec[] = [];
  for (const lane of world.land.lanes) {
    for (let i = 0; i + 1 < lane.points.length; i += 1) {
      const a = lane.points[i], b = lane.points[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 4));
      for (let k = 0; k <= n; k += 1) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
        if (!pts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.2)) pts.push(p);
      }
    }
  }
  return pts;
}

/** The part a tower spot has by its place; null on a land without the march, for a spot that takes no tower, and where the place says nothing. */
export function placeRole(world: World, spotId: string): PlaceRole | null {
  if (!world.land.march) return null;
  const spot = world.land.spots.find((s) => s.id === spotId);
  if (!spot || spot.kind !== 'tower') return null;
  const towers = world.content.buildings.tower.variants;
  const tar = towers.find((v) => v.aura)?.aura;
  const tarReach = tar ? (tar.march?.radius ?? tar.radius) + 0.5 : TAR_REACH;
  const thrower = towers.find((v) => v.attack?.minRange !== undefined)?.attack;
  const shooter = towers.find((v) => v.attack && v.attack.minRange === undefined)?.attack;
  const m = { x: spot.x + (spot.w ?? 1) / 2, y: spot.y + (spot.h ?? 1) / 2 };
  const road = roadPoints(world);
  const within = road.filter((p) => Math.hypot(p.x - m.x, p.y - m.y) <= tarReach).length * 0.25;
  const nearest = road.reduce((d, p) => Math.min(d, Math.hypot(p.x - m.x, p.y - m.y)), Infinity);
  const flight = world.land.lanes.reduce((d, l) => (l.flight && l.flight.length > 1 ? Math.min(d, toSegment(m, l.flight[0], l.flight[l.flight.length - 1])) : d), Infinity);
  const c = world.land.castle;
  const castle = Math.hypot(c.x + c.w / 2 - m.x, c.y + c.h / 2 - m.y);
  const range = shooter?.range ?? 5.5;
  // By the castle with the way of those that fly overhead: the shooters' place, whatever else is near.
  if (castle <= range && flight <= range / 2) return 'arrows';
  if (within >= TURN_CELLS) return 'tar';
  // Out of tar's reach, and the road no nearer than a thrower throws nor further than it carries.
  if (thrower && nearest > tarReach && nearest >= (thrower.minRange ?? 0) + 1 && nearest <= thrower.range - 1) return 'catapult';
  if (nearest <= tarReach) return 'road';
  return null;
}
