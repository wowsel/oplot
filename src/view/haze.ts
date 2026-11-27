/**
 * Where the shade round the land lies and where the mist of the night gathers, as plain
 * arithmetic. Both are soft by their making: the shade begins at nothing on the land's edge and
 * deepens along a wavering line; the mist is a list of low banks, thick at the edges of the land
 * and thin inside its walls.
 */
import type { LandDef } from '../sim/defs';
import { CELL_H, CELL_W } from './camera';

const smooth = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/** The deepest the shade gets. */
const DEEPEST = 0.84;
/** World points from the land's edge to the full shade. */
const REACH = 330;

/**
 * How deep the shade is at a point (world points; the land lies from (0, 0) to (w, h)): 0 on the
 * land, rising smoothly from its edge. The distance is bent by slow waves, so that a line of equal
 * shade wanders instead of running parallel to the edge.
 */
export function shadeAt(x: number, y: number, w: number, h: number): number {
  const dx = x < 0 ? -x : x > w ? x - w : 0;
  const dy = y < 0 ? -y : y > h ? y - h : 0;
  const d = Math.hypot(dx, dy);
  if (d === 0) return 0;
  const wave = Math.sin(x / 131 + 0.7) * 0.5 + Math.sin(y / 97 + 2.1) * 0.5 + Math.sin((x + y) / 211) * 0.45 + Math.sin((x - y) / 67 + 1.3) * 0.25;
  // The waves grow with the distance: at the edge itself there is nothing to bend.
  const bent = d * (1 + 0.42 * wave);
  return DEEPEST * smooth(bent / REACH);
}

export interface FogBank {
  /** The middle of the bank and its size, in world points. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** How thick it is at its thickest, 0…1. */
  alpha: number;
  /** How far it wanders to either side, and how long one wandering takes, in milliseconds. */
  drift: number;
  period: number;
  phase: number;
  /** Lies at the edge of the land, where the enemy comes from, or over the water. */
  edge: boolean;
  /** Shown mirrored, so that the banks do not all look alike. */
  turn: boolean;
}

/** The yard inside the walls, in cells: what the walls and the water of the land enclose around its castle. */
export function yardOf(land: LandDef): { x0: number; x1: number; y0: number; y1: number } {
  const c = land.castle;
  const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
  let x0 = 0, x1 = land.width, y0 = 0, y1 = land.height;
  for (const s of land.spots) {
    if (s.kind !== 'wall') continue;
    const w = s.w ?? 1, h = s.h ?? 1;
    // A wall that stands upright on the map closes the yard to the west or to the east; one that lies flat, to the north or south.
    if (h >= w) {
      if (s.x + w <= cx) x0 = Math.max(x0, s.x + w);
      else if (s.x >= cx) x1 = Math.min(x1, s.x);
    } else if (s.y + h <= cy) y0 = Math.max(y0, s.y + h);
    else if (s.y >= cy) y1 = Math.min(y1, s.y);
  }
  // Water closes the yard as a wall does.
  const river = land.cells.findIndex((row) => row.includes('~'));
  if (river >= 0 && river > cy) y1 = Math.min(y1, river);
  return { x0, x1, y0, y1 };
}

/** The banks of mist of a land. */
export function fogBanks(land: LandDef): FogBank[] {
  const yard = yardOf(land);
  const river = land.cells.findIndex((row) => row.includes('~'));
  const south = river >= 0 ? river : land.height;
  const out: FogBank[] = [];
  const add = (cx: number, cy: number, cellsWide: number, alpha: number, edge: boolean): void => {
    const i = out.length;
    const w = cellsWide * CELL_W;
    out.push({
      x: cx * CELL_W, y: cy * CELL_H, w, h: w * (0.36 + (i % 3) * 0.05), alpha,
      drift: 34 + (i * 37) % 40, period: 6200 + (i * 1300) % 5200, phase: i * 2.4, edge, turn: i % 2 === 1,
    });
  };
  const rows = [0.2, 0.5, 0.82].map((k) => k * south);
  // The outer fields, beyond the walls to the west and to the east: open ground, the mist lies light on it.
  // Past the land's edge and over the water it is thick.
  for (const [i, y] of rows.entries()) {
    add(yard.x0 * 0.42, y, 9, 0.23 - (i % 2) * 0.03, true);
    add(yard.x1 + (land.width - yard.x1) * 0.58, y + 0.6, 9, 0.21 + (i % 2) * 0.03, true);
  }
  add(-2.2, south * 0.38, 10, 0.38, true);
  add(land.width + 2.2, south * 0.62, 10, 0.38, true);
  // The north, beyond the wall across the pass.
  for (const k of [0.3, 0.52, 0.74]) add(yard.x0 + (yard.x1 - yard.x0) * k, Math.max(0.6, yard.y0 * 0.4), 8, 0.2, true);
  // Over the water.
  if (river >= 0) for (const k of [0.14, 0.42, 0.68, 0.92]) add(land.width * k, river + 0.6, 9, 0.3, true);
  // Inside the walls: a breath of it, no more.
  const mx = (yard.x0 + yard.x1) / 2;
  const top = yard.y0, bottom = yard.y1;
  add(mx - (yard.x1 - yard.x0) * 0.24, top + (bottom - top) * 0.3, 7, 0.06, false);
  add(mx + (yard.x1 - yard.x0) * 0.22, top + (bottom - top) * 0.72, 7, 0.06, false);
  add(mx, top + (bottom - top) * 0.5, 6, 0.05, false);
  return out;
}
