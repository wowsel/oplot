import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { outerKind, outerTiles, plainPatches, roadsOut } from '../../src/view/ground';

describe('the outside of a land', () => {
  for (const land of Object.values(CONTENT.lands)) {
    it(`runs on as ${land.id}'s own edge: rock as rock, water as water, else grass, cut from plain cells`, () => {
      for (const kind of ['.', '#', '~'] as const) {
        const pool = plainPatches(land, kind);
        expect(pool.length, kind).toBeGreaterThan(0);
        for (const p of pool) {
          expect(land.cells[p.y][p.x]).toBe(kind);
          // No patch touches a spot: no plot, wall or building is carried outside.
          for (const s of land.spots) {
            const far = p.x + 1 < s.x || p.x > s.x + (s.w ?? 1) || p.y + 1 < s.y || p.y > s.y + (s.h ?? 1);
            expect(far, `${p.x},${p.y} by ${s.id}`).toBe(true);
          }
        }
      }
      const tiles = outerTiles(land, 8);
      const seen = new Set(tiles.map((t) => `${t.x},${t.y}`));
      for (let y = -8; y < land.height + 8; y += 1) {
        for (let x = -8; x < land.width + 8; x += 1) {
          const inside = x >= 0 && y >= 0 && x < land.width && y < land.height;
          expect(seen.has(`${x},${y}`), `${x},${y}`).toBe(!inside);
        }
      }
      for (const t of tiles) {
        const from = land.cells[t.fromY][t.fromX];
        expect(from, `${t.x},${t.y}`).toBe(outerKind(land, t.x, t.y));
      }
      // Below the river it stays water.
      expect(tiles.filter((t) => t.y >= land.height).every((t) => land.cells[t.fromY][t.fromX] === '~')).toBe(true);
    });

    it(`lets every gate's road of ${land.id} lead out of the land`, () => {
      const roads = roadsOut(land);
      for (const g of land.gates) {
        expect(roads.some((r) => r.x === g.x && r.y === g.y), g.id).toBe(true);
      }
      for (const r of roads) {
        expect(land.cells[r.y][r.x]).toBe('=');
        const out = { x: r.x + r.dx, y: r.y + r.dy };
        expect(out.x < 0 || out.y < 0 || out.x >= land.width || out.y >= land.height).toBe(true);
      }
    });
  }
});
