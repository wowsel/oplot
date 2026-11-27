import type { Rect, Vec } from './defs';

export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Distance from a point to the nearest point of a block of cells; zero inside it. */
export function distToRect(p: Vec, r: Rect): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/** The point of a block of cells nearest to `p`. */
export function nearestInRect(p: Vec, r: Rect): Vec {
  return { x: Math.min(Math.max(p.x, r.x), r.x + r.w), y: Math.min(Math.max(p.y, r.y), r.y + r.h) };
}

/** Shortest distance from a point to a polyline, in cells. */
export function distanceToPolyline(points: readonly Vec[], p: Vec): number {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = points[i], b = points[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    best = Math.min(best, Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t)));
  }
  return best;
}

/** A polyline measured once: where each point lies along it and how long it is. */
export interface Track {
  points: readonly Vec[];
  /** Distance from the start to each point. */
  at: readonly number[];
  length: number;
}

export function trackOf(points: readonly Vec[]): Track {
  const at = [0];
  for (let i = 1; i < points.length; i += 1) at.push(at[i - 1] + dist(points[i - 1], points[i]));
  return { points, at, length: at[at.length - 1] };
}

/** Index of the segment that holds distance `d`. */
function segmentAt(t: Track, d: number): number {
  let i = 0;
  while (i + 2 < t.points.length && t.at[i + 1] <= d) i += 1;
  return i;
}

/** The point at distance `d` from the start; `d` is held within the track. */
export function pointAt(t: Track, d: number): Vec {
  const c = Math.min(Math.max(d, 0), t.length);
  const i = segmentAt(t, c);
  const a = t.points[i], b = t.points[i + 1];
  const len = t.at[i + 1] - t.at[i];
  const k = len === 0 ? 0 : (c - t.at[i]) / len;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

/** Unit vector pointing to the left of the direction of travel at distance `d`. */
export function leftAt(t: Track, d: number): Vec {
  const i = segmentAt(t, Math.min(Math.max(d, 0), t.length));
  const a = t.points[i], b = t.points[i + 1];
  const len = dist(a, b) || 1;
  return { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
}

/** The nearest point of the track to `p`: how far along it lies and how far from `p` it is. */
export function project(t: Track, p: Vec): { d: number; distance: number } {
  let best = { d: 0, distance: Infinity };
  for (let i = 0; i + 1 < t.points.length; i += 1) {
    const a = t.points[i], b = t.points[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const k = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    const distance = Math.hypot(p.x - (a.x + dx * k), p.y - (a.y + dy * k));
    if (distance < best.distance) best = { d: t.at[i] + Math.sqrt(len2) * k, distance };
  }
  return best;
}
