import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { CELL_H, CELL_W } from '../../src/view/camera';
import { fogBanks, shadeAt, yardOf } from '../../src/view/haze';

const land = CONTENT.lands.greenford;
const W = land.width * CELL_W, H = land.height * CELL_H;

describe('the shade round the land', () => {
  it('leaves the land itself alone, up to its very edge', () => {
    for (const [x, y] of [[0, 0], [W, H], [W / 2, H / 2], [0, H / 2], [W / 2, 0], [W, 0], [3, H - 1]]) expect(shadeAt(x, y, W, H)).toBe(0);
  });

  it('begins at nothing: there is no line where the land ends', () => {
    for (let i = 0; i <= 40; i += 1) {
      const along = i / 40;
      expect(shadeAt(-2, along * H, W, H)).toBeLessThan(0.02);
      expect(shadeAt(W + 2, along * H, W, H)).toBeLessThan(0.02);
      expect(shadeAt(along * W, -2, W, H)).toBeLessThan(0.02);
      expect(shadeAt(along * W, H + 2, W, H)).toBeLessThan(0.02);
    }
  });

  it('deepens away from the land, and never to pitch black', () => {
    expect(shadeAt(-600, H / 2, W, H)).toBeGreaterThan(0.7);
    expect(shadeAt(W / 2, -600, W, H)).toBeGreaterThan(0.7);
    expect(shadeAt(W + 500, H + 500, W, H)).toBeGreaterThan(0.7);
    let most = 0;
    for (let x = -W; x <= 2 * W; x += 97) for (let y = -H; y <= 2 * H; y += 89) most = Math.max(most, shadeAt(x, y, W, H));
    expect(most).toBeLessThanOrEqual(0.9);
  });

  it('has no step anywhere: neighbouring points differ by little', () => {
    for (let y = -H; y <= 2 * H; y += 61) {
      let before = shadeAt(-W, y, W, H);
      for (let x = -W + 8; x <= 2 * W; x += 8) {
        const now = shadeAt(x, y, W, H);
        expect(Math.abs(now - before)).toBeLessThan(0.06);
        before = now;
      }
    }
  });

  it('follows no straight line: at one distance from the edge it is deeper here and lighter there', () => {
    // Close to the edge the shade is next to nothing, and so is its wandering; further out it shows.
    for (const d of [120, 200, 280]) {
      const above: number[] = [], left: number[] = [];
      for (let i = 0; i <= 60; i += 1) {
        above.push(shadeAt((i / 60) * W, -d, W, H));
        left.push(shadeAt(-d, (i / 60) * H, W, H));
      }
      expect(Math.max(...above) - Math.min(...above), `above, ${d}`).toBeGreaterThan(0.08);
      expect(Math.max(...left) - Math.min(...left), `left, ${d}`).toBeGreaterThan(0.08);
    }
  });
});

describe('the mist of the night', () => {
  const banks = fogBanks(land);
  const yard = yardOf(land);
  const inYard = (b: { x: number; y: number }) => b.x > yard.x0 * CELL_W && b.x < yard.x1 * CELL_W && b.y > yard.y0 * CELL_H && b.y < yard.y1 * CELL_H;

  it('knows the yard inside the walls', () => {
    const walls = land.spots.filter((s) => s.kind === 'wall');
    expect(walls.length).toBeGreaterThan(0);
    const castle = land.castle;
    expect(yard.x0).toBeLessThan(castle.x);
    expect(yard.x1).toBeGreaterThan(castle.x + castle.w);
    expect(yard.y0).toBeLessThan(castle.y);
    // Every wall stands on the yard's border or outside it, never inside.
    for (const w of walls) {
      const inside = w.x > yard.x0 && w.x + (w.w ?? 1) < yard.x1 && w.y > yard.y0 && w.y + (w.h ?? 1) < yard.y1;
      expect(inside, w.id).toBe(false);
    }
  });

  it('lies thick where the enemy comes from and by the river, and thin inside the walls', () => {
    const edge = banks.filter((b) => b.edge);
    const inner = banks.filter(inYard);
    expect(edge.length).toBeGreaterThanOrEqual(8);
    expect(inner.length).toBeGreaterThanOrEqual(2);
    for (const b of inner) {
      expect(b.edge).toBe(false);
      expect(b.alpha).toBeLessThanOrEqual(0.12);
    }
    for (const b of edge) {
      expect(inYard(b)).toBe(false);
      // Over the open fields it lies lighter than past the land's edge, and still far thicker than in the yard.
      expect(b.alpha).toBeGreaterThanOrEqual(0.18);
      for (const y of inner) expect(b.alpha).toBeGreaterThanOrEqual(y.alpha * 2.5);
    }
    // To the west, to the east, to the north, and over the water.
    expect(edge.some((b) => b.x < yard.x0 * CELL_W)).toBe(true);
    expect(edge.some((b) => b.x > yard.x1 * CELL_W)).toBe(true);
    expect(edge.some((b) => b.y < yard.y0 * CELL_H)).toBe(true);
    const river = land.cells.findIndex((row) => row.includes('~'));
    expect(edge.some((b) => b.y > (river - 0.5) * CELL_H)).toBe(true);
  });

  it('is never thick enough to hide a soldier, and never still', () => {
    for (const b of banks) {
      expect(b.alpha).toBeLessThanOrEqual(0.4);
      expect(b.drift).toBeGreaterThan(10);
      expect(b.period).toBeGreaterThan(3000);
      // Low and wide: mist, not a cloud.
      expect(b.h).toBeLessThan(b.w * 0.6);
    }
  });

  it('is the same every time', () => {
    expect(fogBanks(land)).toEqual(banks);
  });
});
