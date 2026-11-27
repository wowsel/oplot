import { describe, expect, it } from 'vitest';
import { buildGrid, cellIndex, flood, isBlocked, type LandDef } from '../../src/sim';

const land = (cells: string[], width = cells[0]?.length ?? 0, height = cells.length): LandDef => ({
  id: 'test', width, height, cells, castle: { x: 0, y: 0, w: 1, h: 1 }, spots: [], gates: [], lanes: [], nights: [], kingStart: { x: 0.5, y: 0.5 },
});

describe('buildGrid', () => {
  it('blocks rock and water and leaves grass and road open', () => {
    const g = buildGrid(land(['.=#~']));
    expect([0, 1, 2, 3].map((x) => isBlocked(g, x, 0))).toEqual([false, false, true, true]);
  });

  it('treats everything outside the map as blocked', () => {
    const g = buildGrid(land(['..', '..']));
    expect([isBlocked(g, -1, 0), isBlocked(g, 2, 0), isBlocked(g, 0, -1), isBlocked(g, 0, 2)]).toEqual([true, true, true, true]);
  });

  it('names the row when a row has the wrong length', () => {
    expect(() => buildGrid(land(['...', '..'], 3, 2))).toThrow(/row 1 has 2 cells, expected 3/);
  });

  it('names the number of rows when a row is missing', () => {
    expect(() => buildGrid(land(['...'], 3, 2))).toThrow(/1 rows, expected 2/);
  });

  it('names the cell when a character is unknown', () => {
    expect(() => buildGrid(land(['.x.']))).toThrow(/unknown cell 'x' at 1,0/);
  });
});

describe('flood', () => {
  const g = buildGrid(land(['..#..', '..#..', '.....']));

  it('reaches everything connected by 4-way steps', () => {
    const reached = flood(g, [{ x: 0, y: 0 }], new Set());
    expect(reached[cellIndex(g, 4, 0)]).toBe(1);
    expect(reached[cellIndex(g, 2, 0)]).toBe(0);
  });

  it('stops at extra blocked cells', () => {
    const reached = flood(g, [{ x: 0, y: 0 }], new Set([cellIndex(g, 2, 2)]));
    expect(reached[cellIndex(g, 1, 2)]).toBe(1);
    expect(reached[cellIndex(g, 4, 0)]).toBe(0);
  });

  it('reaches nothing from a blocked start', () => {
    expect(Array.from(flood(g, [{ x: 2, y: 0 }], new Set())).every((v) => v === 0)).toBe(true);
  });
});
