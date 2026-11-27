import { describe, expect, it } from 'vitest';
import { CONTENT, STR } from '../../src/content';
import { CASTLE_SPOT, cellIndex, cellsOf, createWorld, flood, footprintOf, isBlocked, spawnsOf, type Vec } from '../../src/sim';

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
const cellOf = (p: Vec) => ({ x: Math.floor(p.x), y: Math.floor(p.y) });

it('keeps the first land first: the screen of lands shows them in this order', () => {
  expect(Object.keys(CONTENT.lands)).toEqual(['greenford', 'stonepass', 'serpentine']);
});

/** What every land must be, whatever its shape: the same rules the first land was made by. */
describe.each(Object.keys(CONTENT.lands))('the land %s', (landId) => {
  const WORLD = createWorld(CONTENT, landId);
  const { land, grid } = WORLD;
  const cells = (spotId: string) => cellsOf(footprintOf(WORLD, spotId)!);
  const castleCells = () => cells(CASTLE_SPOT);
  const wallCells = () => new Set(land.spots.filter((s) => s.kind === 'wall').flatMap((s) => cells(s.id)).map((c) => cellIndex(grid, c.x, c.y)));
  const aroundCastle = () =>
    castleCells()
      .flatMap((c) => [{ x: c.x + 1, y: c.y }, { x: c.x - 1, y: c.y }, { x: c.x, y: c.y + 1 }, { x: c.x, y: c.y - 1 }])
      .filter((c) => !castleCells().some((k) => k.x === c.x && k.y === c.y));
  const inYard = (yard: Uint8Array, id: string) => cells(id).every((c) => yard[cellIndex(grid, c.x, c.y)] === 1);
  /** What is asked of a land with walls only: a land of the march has none, and its own rules are in march-lands.test.ts. */
  const walled: typeof it = land.march ? ((() => undefined) as unknown as typeof it) : it;

  it('names every gate in the player\'s language, each differently', () => {
    const names = land.gates.map((g) => STR[`gate.${land.id}.${g.id}`]);
    for (const [i, name] of names.entries()) expect(name, land.gates[i].id).toMatch(/[А-Яа-я]/);
    expect(new Set(names).size).toBe(names.length);
  });

  it('has a name and a description', () => {
    expect(STR[`land.${landId}`]).toMatch(/\S/);
    expect(STR[`land.${landId}.desc`]).toMatch(/\S/);
  });

  it('is at most 32 cells wide — the painted ground is one texture — and has unique spot ids', () => {
    expect(grid.w).toBeLessThanOrEqual(32);
    expect(grid.h).toBeLessThanOrEqual(32);
    expect(land.id).toBe(landId);
    expect(new Set(land.spots.map((s) => s.id)).size).toBe(land.spots.length);
  });

  it('puts every footprint and the castle on open ground, with no two on the same cell', () => {
    const taken = new Set<number>();
    for (const c of [...land.spots.flatMap((s) => cells(s.id)), ...castleCells()]) {
      expect(isBlocked(grid, c.x, c.y)).toBe(false);
      const i = cellIndex(grid, c.x, c.y);
      expect(taken.has(i)).toBe(false);
      taken.add(i);
    }
    const king = cellOf(land.kingStart);
    expect(isBlocked(grid, king.x, king.y)).toBe(false);
  });

  it('opens one gate or more on night 1, and every gate by the last night', () => {
    expect(land.gates.some((g) => g.firstNight === 1)).toBe(true);
    for (const g of land.gates) expect(g.firstNight).toBeLessThanOrEqual(land.nights.length);
  });

  it('gives every gate one lane that starts in the gate cell and ends next to the castle', () => {
    expect(land.lanes.map((l) => l.gateId).sort()).toEqual(land.gates.map((g) => g.id).sort());
    for (const lane of land.lanes) {
      const gate = land.gates.find((g) => g.id === lane.gateId)!;
      expect(cellOf(lane.points[0])).toEqual({ x: gate.x, y: gate.y });
      const end = cellOf(lane.points.at(-1)!);
      expect(aroundCastle().some((c) => c.x === end.x && c.y === end.y), lane.gateId).toBe(true);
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

  walled('puts exactly one wall spot on each lane, and no other spot on any lane', () => {
    const walls = land.spots.filter((s) => s.kind === 'wall').map((s) => s.id).sort();
    expect(land.lanes.map((l) => l.wallSpotId).sort()).toEqual(walls);
    for (const lane of land.lanes) {
      const crossed = new Set(samples(lane.points).map((p) => cellIndex(grid, cellOf(p).x, cellOf(p).y)));
      const onLane = land.spots.filter((s) => cells(s.id).some((c) => crossed.has(cellIndex(grid, c.x, c.y)))).map((s) => s.id);
      expect(onLane, lane.gateId).toEqual([lane.wallSpotId]);
    }
  });

  walled('makes every pass three cells wide and fills it with its wall', () => {
    for (const lane of land.lanes) {
      const wall = footprintOf(WORLD, lane.wallSpotId!)!;
      expect(Math.max(wall.w, wall.h)).toBe(3);
      expect(Math.min(wall.w, wall.h)).toBe(1);
      // One step past either end of the wall is rock or water: nothing walks around it.
      const along = wall.w === 3 ? { x: 1, y: 0 } : { x: 0, y: 1 };
      expect(isBlocked(grid, wall.x - along.x, wall.y - along.y)).toBe(true);
      expect(isBlocked(grid, wall.x + along.x * 3, wall.y + along.y * 3)).toBe(true);
    }
  });

  walled('seals the castle yard when every wall stands: the barracks inside, the gates, mills and mines outside', () => {
    const yard = flood(grid, aroundCastle(), wallCells());
    for (const s of land.spots.filter((x) => ['archers', 'infantry'].includes(x.kind))) expect(inYard(yard, s.id), s.id).toBe(true);
    for (const s of land.spots.filter((x) => ['mine', 'mill'].includes(x.kind))) expect(inYard(yard, s.id), s.id).toBe(false);
    for (const gate of land.gates) expect(yard[cellIndex(grid, gate.x, gate.y)], gate.id).toBe(0);
  });

  walled('puts every barracks two cells behind the wall of a pass, each at a pass of its own or sharing it with one of the other kind', () => {
    const walls = land.spots.filter((s) => s.kind === 'wall');
    const passOf = new Map<string, string>();
    for (const s of land.spots.filter((x) => ['archers', 'infantry'].includes(x.kind))) {
      // Two open cells between the barracks and the wall, measured the way the wall is crossed.
      const wall = walls.find((w) => {
        const r = footprintOf(WORLD, w.id)!;
        const across = r.w > r.h ? Math.abs(s.y - r.y) : Math.abs(s.x - r.x);
        const along = r.w > r.h ? s.x - r.x : s.y - r.y;
        return across === 2 && along >= -1 && along <= 3;
      });
      expect(wall, s.id).toBeDefined();
      passOf.set(s.id, wall!.id);
    }
    for (const w of walls) {
      const kinds = land.spots.filter((s) => passOf.get(s.id) === w.id).map((s) => s.kind);
      expect(new Set(kinds).size, w.id).toBe(kinds.length);
    }
  });

  it('lets every gate reach the castle when no wall is built', () => {
    const open = flood(grid, aroundCastle(), new Set());
    for (const gate of land.gates) expect(open[cellIndex(grid, gate.x, gate.y)], gate.id).toBe(1);
  });

  walled('lets every gate reach its own wall when every wall stands: a wall is in the way, not a dead end', () => {
    for (const lane of land.lanes) {
      const gate = land.gates.find((g) => g.id === lane.gateId)!;
      const field = flood(grid, [gate], wallCells());
      const wall = footprintOf(WORLD, lane.wallSpotId!)!;
      const touches = cellsOf(wall).some((c) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => field[cellIndex(grid, c.x + dx, c.y + dy)] === 1));
      expect(touches, lane.gateId).toBe(true);
    }
  });

  it('leaves open ground before every gate: nothing stands within five cells of one', () => {
    for (const s of land.spots) {
      const r = footprintOf(WORLD, s.id)!;
      const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      for (const gate of land.gates) {
        expect(Math.hypot(c.x - (gate.x + 0.5), c.y - (gate.y + 0.5)), `${s.id} from ${gate.id}`).toBeGreaterThanOrEqual(5);
      }
    }
  });

  it('leaves room for a squad beside every farm: a free block of 2×2 within two cells of it, off the lanes', () => {
    const taken = new Set([...land.spots.flatMap((s) => cells(s.id)), ...castleCells()].map((c) => cellIndex(grid, c.x, c.y)));
    for (const lane of land.lanes) for (const p of samples(lane.points)) taken.add(cellIndex(grid, cellOf(p).x, cellOf(p).y));
    const free = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < grid.w && y < grid.h && !isBlocked(grid, x, y) && !taken.has(cellIndex(grid, x, y));
    for (const s of land.spots.filter((x) => ['mine', 'mill'].includes(x.kind))) {
      let found = false;
      for (let y = s.y - 2; y <= s.y + 1 && !found; y += 1) {
        for (let x = s.x - 2; x <= s.x + 1 && !found; x += 1) {
          found = free(x, y) && free(x + 1, y) && free(x, y + 1) && free(x + 1, y + 1);
        }
      }
      expect(found, s.id).toBe(true);
    }
  });

  it('puts each mine in the field of a gate that is open from night 1 or 2', () => {
    for (const mine of land.spots.filter((s) => s.kind === 'mine')) {
      const at = cells(mine.id)[0];
      const early = land.gates.filter((g) => g.firstNight <= 2).some((g) => flood(grid, [g], wallCells())[cellIndex(grid, at.x, at.y)] === 1);
      expect(early, mine.id).toBe(true);
    }
  });

  it('has ten nights the simulation takes, each through gates already open', () => {
    expect(land.nights).toHaveLength(10);
    land.nights.forEach((night, n) => {
      expect(spawnsOf(WORLD, night).length).toBeGreaterThan(0);
      expect(spawnsOf(WORLD, night).length).toBeLessThanOrEqual(CONTENT.combat.maxNightEnemies);
      for (const wave of night) expect(land.gates.find((g) => g.id === wave.gateId)!.firstNight, `night ${n + 1} ${wave.gateId}`).toBeLessThanOrEqual(n + 1);
    });
  });
});
