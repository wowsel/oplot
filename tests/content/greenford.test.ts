import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { CASTLE_SPOT, cellIndex, cellsOf, createWorld, flood, footprintOf, isBlocked, spotsNearLane, type Vec } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const { land, grid } = WORLD;
const cells = (spotId: string) => cellsOf(footprintOf(WORLD, spotId)!);
const wallCells = () => new Set(land.spots.filter((s) => s.kind === 'wall').flatMap((s) => cells(s.id)).map((c) => cellIndex(grid, c.x, c.y)));
const cellOf = (p: Vec) => ({ x: Math.floor(p.x), y: Math.floor(p.y) });

/** Points every quarter of a cell along a polyline. */
function samples(points: readonly Vec[]): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = points[i], b = points[i + 1];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 4);
    for (let k = 0; k <= steps; k += 1) out.push({ x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps });
  }
  return out;
}

const castleCells = () => cells(CASTLE_SPOT);

/** Open cells that touch the castle. */
const aroundCastle = () =>
  castleCells()
    .flatMap((c) => [{ x: c.x + 1, y: c.y }, { x: c.x - 1, y: c.y }, { x: c.x, y: c.y + 1 }, { x: c.x, y: c.y - 1 }])
    .filter((c) => !castleCells().some((k) => k.x === c.x && k.y === c.y));

describe('greenford', () => {
  it('is 26×15 and well-formed', () => {
    expect([grid.w, grid.h]).toEqual([26, 15]);
  });

  it('has 15 spots: 2 mills, 2 mines, 4 barracks, 4 towers, 3 walls', () => {
    const count = (kind: string) => land.spots.filter((s) => s.kind === kind).length;
    expect(land.spots).toHaveLength(15);
    expect(new Set(land.spots.map((s) => s.id)).size).toBe(15);
    expect({ mill: count('mill'), mine: count('mine'), archers: count('archers'), infantry: count('infantry'), tower: count('tower'), wall: count('wall') })
      .toEqual({ mill: 2, mine: 2, archers: 2, infantry: 2, tower: 4, wall: 3 });
  });

  it('puts every footprint and the castle on open ground, with no two on the same cell', () => {
    const taken = new Set<number>();
    for (const c of [...land.spots.flatMap((s) => cells(s.id)), ...castleCells()]) {
      expect(isBlocked(grid, c.x, c.y)).toBe(false);
      const i = cellIndex(grid, c.x, c.y);
      expect(taken.has(i)).toBe(false);
      taken.add(i);
    }
  });

  it('opens the west and east gates on night 1 and the north gate on night 5', () => {
    expect(Object.fromEntries(land.gates.map((g) => [g.id, g.firstNight]))).toEqual({ west: 1, east: 1, north: 5 });
  });

  it('gives every gate one lane that starts in the gate cell and ends next to the castle', () => {
    expect(land.lanes.map((l) => l.gateId).sort()).toEqual(land.gates.map((g) => g.id).sort());
    for (const lane of land.lanes) {
      const gate = land.gates.find((g) => g.id === lane.gateId)!;
      expect(cellOf(lane.points[0])).toEqual({ x: gate.x, y: gate.y });
      const end = cellOf(lane.points.at(-1)!);
      expect(aroundCastle().some((c) => c.x === end.x && c.y === end.y)).toBe(true);
    }
  });

  it('runs every lane over open cells only', () => {
    for (const lane of land.lanes) {
      for (const p of samples(lane.points)) {
        const c = cellOf(p);
        expect(isBlocked(grid, c.x, c.y), `${lane.gateId} at ${p.x},${p.y}`).toBe(false);
      }
    }
  });

  it('puts exactly one wall spot on each lane, and no other spot on any lane', () => {
    const walls = land.spots.filter((s) => s.kind === 'wall').map((s) => s.id).sort();
    expect(land.lanes.map((l) => l.wallSpotId).sort()).toEqual(walls);
    for (const lane of land.lanes) {
      const crossed = new Set(samples(lane.points).map((p) => cellIndex(grid, cellOf(p).x, cellOf(p).y)));
      const onLane = land.spots.filter((s) => cells(s.id).some((c) => crossed.has(cellIndex(grid, c.x, c.y)))).map((s) => s.id);
      expect(onLane).toEqual([lane.wallSpotId]);
    }
  });

  it('seals the castle yard when all three walls stand: mills and inner towers inside, the rest outside', () => {
    const yard = flood(grid, aroundCastle(), wallCells());
    const inside = (id: string) => cells(id).every((c) => yard[cellIndex(grid, c.x, c.y)] === 1);
    expect(['M1', 'M2', 'T1', 'T2'].map(inside)).toEqual([true, true, true, true]);
    expect(['R1', 'R2', 'T3', 'T4', 'BA1', 'BA2', 'BI1', 'BI2'].map(inside)).toEqual(Array(8).fill(false));
    for (const gate of land.gates) expect(yard[cellIndex(grid, gate.x, gate.y)]).toBe(0);
  });

  it('lets every gate reach the castle when no wall is built', () => {
    const open = flood(grid, aroundCastle(), new Set());
    for (const gate of land.gates) expect(open[cellIndex(grid, gate.x, gate.y)]).toBe(1);
  });

  it('puts each mine in the field of a gate that is open from the first night', () => {
    for (const [mine, gateId] of [['R1', 'west'], ['R2', 'east']] as const) {
      const gate = land.gates.find((g) => g.id === gateId)!;
      const field = flood(grid, [gate], wallCells());
      const at = cells(mine)[0];
      expect(field[cellIndex(grid, at.x, at.y)]).toBe(1);
      expect(gate.firstNight).toBe(1);
    }
  });

  it('makes every pass three cells wide and fills it with its wall', () => {
    for (const lane of land.lanes) {
      const wall = footprintOf(WORLD, lane.wallSpotId!)!;
      expect(Math.max(wall.w, wall.h)).toBe(3);
      expect(Math.min(wall.w, wall.h)).toBe(1);
      // One step past either end of the wall is rock: nothing walks around it.
      const along = wall.w === 3 ? { x: 1, y: 0 } : { x: 0, y: 1 };
      expect(isBlocked(grid, wall.x - along.x, wall.y - along.y)).toBe(true);
      expect(isBlocked(grid, wall.x + along.x * 3, wall.y + along.y * 3)).toBe(true);
    }
  });

  // Enemies that keep to a lane attack buildings whose centre is within 2 cells of it (spec 6.2).
  it('exposes the outer fields and the inner towers to the lanes, and keeps the mills out of reach', () => {
    const near = Object.fromEntries(land.lanes.map((l) => [l.gateId, spotsNearLane(WORLD, l, 2)]));
    expect(near).toEqual({
      west: ['T2', 'R1', 'T3', 'BA2', 'BI1'],
      east: ['T1', 'R2', 'T4', 'BI2', 'BA1'],
      north: [],
    });
  });
});
