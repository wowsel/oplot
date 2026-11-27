/**
 * Marks at the edge of the screen for what is out of sight: where to put them and which way they
 * point. Plain arithmetic in screen points.
 */
import type { Point, Viewport } from './camera';

export interface EdgeBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The part of the screen marks may be put in: inside the edges, clear of the panels. */
export const edgeBox = (vp: Viewport, pad: { top: number; side: number; bottom: number }): EdgeBox => ({
  left: pad.side, top: pad.top, right: vp.w - pad.side, bottom: vp.h - pad.bottom,
});

export const inBox = (p: Point, b: EdgeBox): boolean => p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom;

export interface EdgeMark {
  /** Where the mark sits, on the edge of the box. */
  x: number;
  y: number;
  /** The way it points, in radians: towards what is out of sight. */
  angle: number;
  /** How many things it stands for. */
  count: number;
}

/** The point of the box's edge on the way from its middle to `p`, for a `p` outside the box. */
export function toEdge(p: Point, b: EdgeBox): { x: number; y: number; angle: number } {
  const cx = (b.left + b.right) / 2;
  const cy = (b.top + b.bottom) / 2;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const kx = dx === 0 ? Infinity : (dx > 0 ? b.right - cx : b.left - cx) / dx;
  const ky = dy === 0 ? Infinity : (dy > 0 ? b.bottom - cy : b.top - cy) / dy;
  const k = Math.min(kx, ky);
  return { x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx) };
}

/**
 * One mark for every bunch of points out of sight: points whose marks would sit within `merge`
 * points of each other share one. Points in sight get none.
 */
export function edgeMarks(points: readonly Point[], b: EdgeBox, merge: number): EdgeMark[] {
  const marks: (EdgeMark & { sx: number; sy: number; sa: { x: number; y: number } })[] = [];
  for (const p of points) {
    if (inBox(p, b)) continue;
    const e = toEdge(p, b);
    const near = marks.find((m) => Math.hypot(m.x - e.x, m.y - e.y) <= merge);
    if (near) {
      near.count += 1;
      near.sx += e.x;
      near.sy += e.y;
      near.sa.x += Math.cos(e.angle);
      near.sa.y += Math.sin(e.angle);
      near.x = near.sx / near.count;
      near.y = near.sy / near.count;
      near.angle = Math.atan2(near.sa.y, near.sa.x);
    } else {
      marks.push({ x: e.x, y: e.y, angle: e.angle, count: 1, sx: e.x, sy: e.y, sa: { x: Math.cos(e.angle), y: Math.sin(e.angle) } });
    }
  }
  return marks.map(({ x, y, angle, count }) => ({ x, y, angle, count }));
}

export interface PlateBox {
  x0: number;
  y0: number;
  w: number;
  h: number;
}

/**
 * Moves plates clear of each other: each one that lies on a plate laid before it is put under it —
 * or above it, where there is no room under — a little apart. Between `top` and `bottom` of the screen.
 */
export function stackPlates(plates: PlateBox[], top: number, bottom: number, apart = 4): void {
  const hits = (a: PlateBox, b: PlateBox): boolean =>
    a.x0 < b.x0 + b.w + apart && b.x0 < a.x0 + a.w + apart && a.y0 < b.y0 + b.h + apart && b.y0 < a.y0 + a.h + apart;
  for (let i = 1; i < plates.length; i += 1) {
    const p = plates[i];
    // Down first; if the screen ends, back to where it was and up.
    const home = p.y0;
    let down = true;
    for (let tries = 0; tries < plates.length * 2; tries += 1) {
      const on = plates.slice(0, i).find((o) => hits(p, o));
      if (!on) break;
      if (down) {
        p.y0 = on.y0 + on.h + apart;
        if (p.y0 + p.h > bottom) {
          down = false;
          p.y0 = home;
        }
      } else {
        p.y0 = Math.max(top, on.y0 - p.h - apart);
        if (p.y0 === top && plates.slice(0, i).some((o) => hits(p, o))) break;
      }
    }
  }
}
