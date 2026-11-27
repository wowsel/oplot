import type { LandDef } from './defs';

export interface Grid {
  w: number;
  h: number;
  /** 1 where terrain is impassable, row by row. */
  blocked: Uint8Array;
}

const KNOWN = new Set(['.', '=', '#', '~']);

/** Builds the terrain grid of a land. Throws on malformed data: that is an authoring error. */
export function buildGrid(land: LandDef): Grid {
  if (land.cells.length !== land.height) {
    throw new Error(`${land.id}: ${land.cells.length} rows, expected ${land.height}`);
  }
  const blocked = new Uint8Array(land.width * land.height);
  land.cells.forEach((row, y) => {
    if (row.length !== land.width) {
      throw new Error(`${land.id}: row ${y} has ${row.length} cells, expected ${land.width}`);
    }
    for (let x = 0; x < row.length; x += 1) {
      const c = row[x];
      if (!KNOWN.has(c)) throw new Error(`${land.id}: unknown cell '${c}' at ${x},${y}`);
      if (c === '#' || c === '~') blocked[y * land.width + x] = 1;
    }
  });
  return { w: land.width, h: land.height, blocked };
}

export const cellIndex = (g: Grid, x: number, y: number): number => y * g.w + x;

export const inBounds = (g: Grid, x: number, y: number): boolean => x >= 0 && y >= 0 && x < g.w && y < g.h;

/** Out-of-bounds counts as blocked. */
export const isBlocked = (g: Grid, x: number, y: number): boolean =>
  !inBounds(g, x, y) || g.blocked[cellIndex(g, x, y)] === 1;

/** Cells reachable from `starts` by 4-way steps, never entering terrain or `extraBlocked` cells. */
export function flood(g: Grid, starts: readonly { x: number; y: number }[], extraBlocked: ReadonlySet<number>): Uint8Array {
  const reached = new Uint8Array(g.w * g.h);
  const queue: number[] = [];
  const visit = (x: number, y: number) => {
    if (isBlocked(g, x, y)) return;
    const i = cellIndex(g, x, y);
    if (reached[i] || extraBlocked.has(i)) return;
    reached[i] = 1;
    queue.push(i);
  };
  for (const s of starts) visit(s.x, s.y);
  for (let head = 0; head < queue.length; head += 1) {
    const i = queue[head];
    const x = i % g.w;
    const y = (i - x) / g.w;
    visit(x + 1, y);
    visit(x - 1, y);
    visit(x, y + 1);
    visit(x, y - 1);
  }
  return reached;
}
