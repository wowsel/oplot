/**
 * Which building spot a point of the field belongs to. A spot answers to its footprint, widened to
 * the least size a finger needs, and a standing building also to its body above the footprint.
 * And which of the player's soldiers: a man answers to a circle round the middle of his body.
 */
import { CASTLE_SPOT, buildingAt, footprintOf, type GameState, type World } from '../sim';

export interface Reach {
  /** The least width and height of a spot's area, in cells. */
  minW: number;
  minH: number;
  /** How far above its footprint a building's body is seen, in cells. */
  bodyUp: number;
}

/** The least size of a touch target, in points. */
export const MIN_TARGET = 48;

/** The reach of spots at a given size of a cell on the screen, in points. */
export const reachAt = (cellW: number, cellH: number): Reach => ({
  minW: MIN_TARGET / cellW,
  minH: MIN_TARGET / cellH,
  bodyUp: 0.7,
});

/** The spot at the point (in cells), the castle included; the nearest one when the areas of two overlap. Null on open ground. */
export function spotAt(state: GameState, world: World, x: number, y: number, reach: Reach): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const id of [CASTLE_SPOT, ...world.land.spots.map((s) => s.id)]) {
    const r = footprintOf(world, id)!;
    const b = buildingAt(state, id);
    const w = Math.max(r.w, reach.minW);
    const h = Math.max(r.h, reach.minH);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const up = b && !b.ruined && b.hp > 0 ? reach.bodyUp : 0;
    if (x < cx - w / 2 || x > cx + w / 2 || y < cy - h / 2 - up || y > cy + h / 2) continue;
    const d = Math.hypot(x - cx, y - cy);
    if (d < bestD) {
      best = id;
      bestD = d;
    }
  }
  return best;
}

/** A soldier is drawn standing up from the point he is at: the middle of his body is this far above it, in cells. */
export const BODY_UP = 0.4;
/** The least width of a soldier's area under a finger, in points. */
export const MAN_TARGET = 44;

/** How near a press must be to a soldier, in points of the screen. */
export interface ManReach {
  /** The press is his: generous under a finger. */
  near: number;
  /** The press is clearly on the man and on nothing behind him: his body, no more. */
  clear: number;
}

/** The reach of soldiers at a given width of a cell on the screen, in points. */
export const manReachAt = (cellW: number, touch: boolean): ManReach => {
  const body = 0.3 * cellW;
  const near = Math.max(0.42 * cellW, touch ? MAN_TARGET / 2 : 0);
  return { near, clear: Math.min(near, Math.max(body, touch ? 14 : 9)) };
};

export interface ManHit {
  /** The squad the soldier belongs to: the spot of its house. */
  squad: string;
  /** How far the press is from the middle of his body, in points. */
  d: number;
  /** Whether it is clearly on him. */
  clear: boolean;
}

/**
 * The player's soldier at the point (in cells): the nearest living one whose body is within reach;
 * null when there is none. `cell` is the size of a cell on the screen, in points.
 */
export function soldierAt(state: GameState, x: number, y: number, cell: { w: number; h: number }, reach: ManReach): ManHit | null {
  let best: ManHit | null = null;
  for (const u of state.units) {
    if (u.side !== 'ally' || u.soldier === null || u.hp <= 0) continue;
    if (!Object.hasOwn(state.squads, u.soldier.squad)) continue;
    const d = Math.hypot((u.x - x) * cell.w, (u.y - BODY_UP - y) * cell.h);
    if (d <= reach.near && (best === null || d < best.d)) best = { squad: u.soldier.squad, d, clear: d <= reach.clear };
  }
  return best;
}
