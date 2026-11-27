/**
 * The ground of a land painted from its grid of cells: grass, road, rock, water, and a strip of
 * forest around the land so that the screen has no bare edges. Used while the art has no painted
 * background. Draws on a plain 2D canvas context; one unit is one world point.
 */
import type { LandDef } from '../sim/defs';
import { CELL_H, CELL_W } from './camera';
import { shade } from './sprites';

/** Cells painted around the land on every side. */
export const GROUND_MARGIN = 4;

type Terrain = '.' | '=' | '#' | '~' | 'F';

/** A fixed scatter: the same cell always gets the same number in 0…1. */
export function scatter(x: number, y: number, salt: number): number {
  let h = Math.imul(x * 374761393 + y * 668265263 + salt * 2147483647, 1274126177);
  h ^= h >>> 13;
  h = Math.imul(h, 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** What lies at a cell, the strip around the land included: roads, rock and water run on; grass turns to forest. */
export function terrainAt(land: LandDef, x: number, y: number): Terrain {
  const inside = x >= 0 && y >= 0 && x < land.width && y < land.height;
  const cx = Math.min(land.width - 1, Math.max(0, x));
  const cy = Math.min(land.height - 1, Math.max(0, y));
  const cell = land.cells[cy][cx] as Terrain;
  if (inside) return cell;
  // A road leaves the land straight through its edge; it does not spread along the corner.
  if (cell === '=') return x === cx || y === cy ? '=' : 'F';
  return cell === '.' ? 'F' : cell;
}

const GRASS = '#6f9f49';
const ROAD = '#c9a76c';
const ROCK = '#74777e';
const WATER = '#3d7fb9';
const FOREST = '#3d6a33';

export function groundSize(land: LandDef): { w: number; h: number } {
  return { w: (land.width + GROUND_MARGIN * 2) * CELL_W, h: (land.height + GROUND_MARGIN * 2) * CELL_H };
}

export function paintGround(ctx: CanvasRenderingContext2D, land: LandDef): void {
  const m = GROUND_MARGIN;
  const px = (x: number): number => (x + m) * CELL_W;
  const py = (y: number): number => (y + m) * CELL_H;
  const at = (x: number, y: number): Terrain => terrainAt(land, x, y);

  // Base colours, cell by cell.
  for (let y = -m; y < land.height + m; y += 1) {
    for (let x = -m; x < land.width + m; x += 1) {
      const t = at(x, y);
      const tone = (scatter(x, y, 1) - 0.5) * 0.08;
      ctx.fillStyle = shade(t === '=' ? ROAD : t === '#' ? shade(GRASS, -0.25) : t === '~' ? WATER : t === 'F' ? FOREST : GRASS, tone);
      ctx.fillRect(px(x), py(y), CELL_W + 0.5, CELL_H + 0.5);
    }
  }

  // Details.
  for (let y = -m; y < land.height + m; y += 1) {
    for (let x = -m; x < land.width + m; x += 1) {
      const t = at(x, y);
      const x0 = px(x), y0 = py(y);
      if (t === '.') grass(ctx, x, y, x0, y0);
      else if (t === '=') road(ctx, x, y, x0, y0, at);
      else if (t === '~') water(ctx, x, y, x0, y0, at);
    }
  }
  // Things that stand up are painted row by row, the far ones first, so that the near overlap them.
  for (let y = -m; y < land.height + m; y += 1) {
    for (let x = -m; x < land.width + m; x += 1) {
      const t = at(x, y);
      if (t === '#') rock(ctx, x, y, px(x), py(y));
      else if (t === 'F') trees(ctx, x, y, px(x), py(y));
    }
  }

  // The gates: a pair of dark red banners where the enemy's road enters the land.
  for (const gate of land.gates) banners(ctx, land, gate.x, gate.y, px, py);
}

function grass(ctx: CanvasRenderingContext2D, x: number, y: number, x0: number, y0: number): void {
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i += 1) {
    const gx = x0 + scatter(x, y, 10 + i) * (CELL_W - 8) + 4;
    const gy = y0 + scatter(x, y, 20 + i) * (CELL_H - 8) + 6;
    ctx.strokeStyle = shade(GRASS, scatter(x, y, 30 + i) > 0.5 ? 0.16 : -0.16);
    ctx.beginPath();
    ctx.moveTo(gx - 2, gy);
    ctx.lineTo(gx - 3, gy - 4);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx, gy - 5);
    ctx.moveTo(gx + 2, gy);
    ctx.lineTo(gx + 3, gy - 4);
    ctx.stroke();
  }
  if (scatter(x, y, 40) > 0.86) {
    // A flower now and then.
    const fx = x0 + 10 + scatter(x, y, 41) * (CELL_W - 20);
    const fy = y0 + 10 + scatter(x, y, 42) * (CELL_H - 20);
    ctx.fillStyle = scatter(x, y, 43) > 0.5 ? '#f4e9a6' : '#f1c2c9';
    ctx.beginPath();
    ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function road(
  ctx: CanvasRenderingContext2D, x: number, y: number, x0: number, y0: number, at: (x: number, y: number) => Terrain,
): void {
  // Pebbles.
  for (let i = 0; i < 4; i += 1) {
    const gx = x0 + scatter(x, y, 50 + i) * (CELL_W - 10) + 5;
    const gy = y0 + scatter(x, y, 60 + i) * (CELL_H - 10) + 5;
    ctx.fillStyle = shade(ROAD, scatter(x, y, 70 + i) > 0.5 ? 0.2 : -0.2);
    ctx.beginPath();
    ctx.ellipse(gx, gy, 3, 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // A worn edge wherever the road meets something else.
  ctx.fillStyle = shade(ROAD, -0.22);
  const edge = 4;
  if (at(x, y - 1) !== '=') ctx.fillRect(x0, y0, CELL_W, edge);
  if (at(x, y + 1) !== '=') ctx.fillRect(x0, y0 + CELL_H - edge, CELL_W, edge);
  if (at(x - 1, y) !== '=') ctx.fillRect(x0, y0, edge, CELL_H);
  if (at(x + 1, y) !== '=') ctx.fillRect(x0 + CELL_W - edge, y0, edge, CELL_H);
}

function water(
  ctx: CanvasRenderingContext2D, x: number, y: number, x0: number, y0: number, at: (x: number, y: number) => Terrain,
): void {
  ctx.strokeStyle = 'rgba(214, 236, 250, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i += 1) {
    const wx = x0 + 8 + scatter(x, y, 80 + i) * (CELL_W - 30);
    const wy = y0 + 14 + i * 16 + scatter(x, y, 90 + i) * 6;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.quadraticCurveTo(wx + 5, wy - 4, wx + 10, wy);
    ctx.quadraticCurveTo(wx + 15, wy + 4, wx + 20, wy);
    ctx.stroke();
  }
  if (at(x, y - 1) !== '~') {
    // The bank: sand, then foam.
    ctx.fillStyle = '#d9c38a';
    ctx.fillRect(x0, y0, CELL_W + 0.5, 6);
    ctx.fillStyle = 'rgba(236, 247, 255, 0.75)';
    ctx.fillRect(x0, y0 + 6, CELL_W + 0.5, 2.5);
  }
}

function rock(ctx: CanvasRenderingContext2D, x: number, y: number, x0: number, y0: number): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#2f3136';
  // Two or three boulders, each a lit top over a dark front.
  const count = 2 + Math.floor(scatter(x, y, 100) * 2);
  for (let i = 0; i < count; i += 1) {
    const w = 30 + scatter(x, y, 110 + i) * 16;
    const h = 20 + scatter(x, y, 120 + i) * 10;
    const bx = x0 + 2 + (i / count) * (CELL_W - 20) + scatter(x, y, 130 + i) * 8;
    const by = y0 + 6 + scatter(x, y, 140 + i) * (CELL_H - h - 10);
    const tone = (scatter(x, y, 150 + i) - 0.5) * 0.2;
    ctx.fillStyle = shade(ROCK, tone - 0.3);
    blob(ctx, bx, by + 6, w, h);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = shade(ROCK, tone + 0.18);
    blob(ctx, bx, by, w, h * 0.78);
    ctx.fill();
    ctx.stroke();
  }
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.beginPath();
  ctx.moveTo(x + w * 0.1, y + h * 0.75);
  ctx.lineTo(x, y + h * 0.4);
  ctx.lineTo(x + w * 0.25, y + h * 0.05);
  ctx.lineTo(x + w * 0.7, y);
  ctx.lineTo(x + w, y + h * 0.35);
  ctx.lineTo(x + w * 0.9, y + h * 0.85);
  ctx.lineTo(x + w * 0.5, y + h);
  ctx.closePath();
}

function trees(ctx: CanvasRenderingContext2D, x: number, y: number, x0: number, y0: number): void {
  for (let i = 0; i < 3; i += 1) {
    const tx = x0 + 10 + scatter(x, y, 160 + i) * (CELL_W - 20);
    const ty = y0 + 8 + (i / 3) * (CELL_H - 14) + scatter(x, y, 170 + i) * 6;
    const r = 13 + scatter(x, y, 180 + i) * 6;
    const tone = (scatter(x, y, 190 + i) - 0.5) * 0.24;
    ctx.fillStyle = 'rgba(16, 32, 14, 0.35)';
    ctx.beginPath();
    ctx.ellipse(tx + 3, ty + r * 0.7, r, r * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shade('#2f5a2b', tone);
    ctx.beginPath();
    ctx.arc(tx, ty, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shade('#4b8a3e', tone);
    ctx.beginPath();
    ctx.arc(tx - r * 0.25, ty - r * 0.3, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function banners(
  ctx: CanvasRenderingContext2D, land: LandDef, gx: number, gy: number, px: (x: number) => number, py: (y: number) => number,
): void {
  // The road enters across the edge the gate lies on; the banners stand on either side of it.
  const onSide = gx === 0 || gx === land.width - 1;
  const posts = onSide
    ? [{ x: px(gx) + CELL_W / 2, y: py(gy) - 2 }, { x: px(gx) + CELL_W / 2, y: py(gy + 1) + 12 }]
    : [{ x: px(gx) - 4, y: py(gy) + CELL_H / 2 }, { x: px(gx + 1) + 4, y: py(gy) + CELL_H / 2 }];
  for (const p of posts) {
    ctx.fillStyle = 'rgba(20, 14, 10, 0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + 1, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a2a1c';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y - 34);
    ctx.stroke();
    ctx.fillStyle = '#9a2b26';
    ctx.strokeStyle = '#3a1210';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x + 1, p.y - 34);
    ctx.lineTo(p.x + 18, p.y - 31);
    ctx.lineTo(p.x + 12, p.y - 25);
    ctx.lineTo(p.x + 18, p.y - 19);
    ctx.lineTo(p.x + 1, p.y - 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

/** What lies outside a land, cell by cell: the kind of its nearest edge cell. Roads become grass (a gate's road is drawn on its own). */
export type OuterKind = '.' | '#' | '~';

/** One cell outside the land: where it is, and which cell of the land's picture it is painted with. */
export interface OuterTile {
  x: number;
  y: number;
  kind: OuterKind;
  fromX: number;
  fromY: number;
  flip: boolean;
}

/** The cell of a gate's road at the land's edge, and the way out of the land from it. */
export interface RoadOut {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

const cellOf = (land: LandDef, x: number, y: number): string | null =>
  (x >= 0 && y >= 0 && x < land.width && y < land.height ? land.cells[y][x] : null);

export function outerKind(land: LandDef, x: number, y: number): OuterKind {
  const c = land.cells[Math.min(land.height - 1, Math.max(0, y))][Math.min(land.width - 1, Math.max(0, x))];
  return c === '~' ? '~' : c === '#' ? '#' : '.';
}

/**
 * Cells of the land that are plain inside of their kind, to be cut out and laid outside: grass with
 * grass all round, rock deep in a massif, water with water on both sides and no ford coming down.
 * None touches a building spot, the castle or a gate. At most `max`, spread over the land.
 */
export function plainPatches(land: LandDef, kind: OuterKind, max = 8): { x: number; y: number }[] {
  const strict = patches(land, kind, max, false);
  // A land whose rock is only thin ridges has no inside of a massif: the middle of a ridge will do.
  return strict.length > 0 || kind !== '#' ? strict : patches(land, kind, max, true);
}

function patches(land: LandDef, kind: OuterKind, max: number, thin: boolean): { x: number; y: number }[] {
  const taken = (x: number, y: number): boolean => {
    const near = (r: { x: number; y: number; w?: number; h?: number }): boolean =>
      x >= r.x - 1 && x <= r.x + (r.w ?? 1) && y >= r.y - 1 && y <= r.y + (r.h ?? 1);
    return near(land.castle) || land.spots.some(near) || land.gates.some((g) => Math.abs(g.x - x) <= 1 && Math.abs(g.y - y) <= 1);
  };
  const found: { x: number; y: number; k: number }[] = [];
  for (let y = 0; y < land.height; y += 1) {
    for (let x = 0; x < land.width; x += 1) {
      if (cellOf(land, x, y) !== kind || taken(x, y)) continue;
      let ok = true;
      if (kind === '~') {
        for (const xx of [x - 1, x + 1]) if (cellOf(land, xx, y) !== '~' || cellOf(land, xx, y - 1) === '=') ok = false;
        if (cellOf(land, x, y - 1) === '=') ok = false;
      } else if (thin) {
        const same = (xx: number, yy: number): boolean => { const c = cellOf(land, xx, yy); return c === kind || c === null; };
        ok = (same(x, y - 1) && same(x, y + 1)) || (same(x - 1, y) && same(x + 1, y));
      } else {
        // Its neighbours of the same kind, the land's edge counting as such for rock (the massifs run off it).
        for (let yy = y - 1; yy <= y + 1 && ok; yy += 1) {
          for (let xx = x - 1; xx <= x + 1 && ok; xx += 1) {
            const c = cellOf(land, xx, yy);
            if (c !== kind && !(c === null && kind === '#')) ok = false;
          }
        }
      }
      if (ok) found.push({ x, y, k: scatter(x, y, 7) });
    }
  }
  found.sort((a, b) => a.k - b.k);
  return found.slice(0, max).map(({ x, y }) => ({ x, y }));
}

/**
 * How the outside of a land is covered, `margin` cells deep on every side, from the land's own
 * picture: each cell outside takes the kind of the nearest edge cell — rock runs on as rock, water as
 * water, anything else as plain grass — painted with a plain cell of that kind cut from the land.
 * Nothing that stands on the land (a plot, a wall, a building) is carried out.
 */
export function outerTiles(land: LandDef, margin: number): OuterTile[] {
  const pools: Record<OuterKind, { x: number; y: number }[]> = {
    '.': plainPatches(land, '.'), '#': plainPatches(land, '#'), '~': plainPatches(land, '~'),
  };
  if (pools['.'].length === 0) return [];
  const out: OuterTile[] = [];
  for (let y = -margin; y < land.height + margin; y += 1) {
    for (let x = -margin; x < land.width + margin; x += 1) {
      if (y >= 0 && y < land.height && x >= 0 && x < land.width) continue;
      const kind = outerKind(land, x, y);
      const from = pools[kind].length > 0 ? pools[kind] : pools['.'];
      const pick = from[Math.floor(scatter(x, y, 3) * from.length) % from.length];
      // Rock is lit from one side: it is never mirrored.
      out.push({ x, y, kind: from === pools[kind] ? kind : '.', fromX: pick.x, fromY: pick.y, flip: kind !== '#' && scatter(x, y, 5) > 0.5 });
    }
  }
  return out;
}

/** The road cells at the land's edge by each gate, with the way out: the road runs on out of the land from there. */
export function roadsOut(land: LandDef): RoadOut[] {
  const out: RoadOut[] = [];
  for (const g of land.gates) {
    const dx = g.x === 0 ? -1 : g.x === land.width - 1 ? 1 : 0;
    const dy = dx !== 0 ? 0 : g.y === 0 ? -1 : g.y === land.height - 1 ? 1 : 0;
    if (dx === 0 && dy === 0) continue;
    // Along the edge from the gate, both ways, while the road goes on.
    for (const step of [-1, 1]) {
      for (let i = step === -1 ? 0 : 1; ; i += step === -1 ? 1 : 1) {
        const x = dx === 0 ? g.x + step * i : g.x;
        const y = dx === 0 ? g.y : g.y + step * i;
        if (cellOf(land, x, y) !== '=') break;
        if (!out.some((r) => r.x === x && r.y === y)) out.push({ x, y, dx, dy });
      }
    }
  }
  return out;
}
