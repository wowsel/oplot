/**
 * Plan 25: what a land of the march must be. Its enemies walk the road and look at nothing, so the
 * rules the first lands were made by — a wall across every lane, a yard behind the walls — give way
 * to these: no walls, a long road that doubles back, room beside it, and spots that have the road
 * within reach twice.
 */
import { describe, expect, it } from 'vitest';
import { reachOf, roadWithin, sharesRoad, stretchesOf, towerPlan } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { CASTLE_SPOT, allowedVariants, cellIndex, cellsOf, createGame, createWorld, distToRect, flood, footprintOf, pointAt, type Vec } from '../../src/sim';

/** Nothing built stands nearer to the middle of a road than this: a pack is 0.9 of a cell to either side of it, and its biggest are 0.45 across. */
const CLEAR = 1.35;

const MARCH = Object.keys(CONTENT.lands).filter((id) => CONTENT.lands[id].march);

it('there is one land of the march, and the other lands have nothing of it', () => {
  expect(MARCH).toEqual(['serpentine']);
  for (const [id, land] of Object.entries(CONTENT.lands)) {
    if (MARCH.includes(id)) continue;
    expect(land.march, id).toBeUndefined();
    expect(land.opens, id).toBeUndefined();
    expect(land.idle, id).toBeUndefined();
    for (const lane of land.lanes) expect(lane.wallSpotId, `${id} ${lane.gateId}`).toBeDefined();
  }
});

describe.each(MARCH)('the land of the march %s', (landId) => {
  const WORLD = createWorld(CONTENT, landId);
  const { land, grid } = WORLD;
  const towers = land.spots.filter((s) => s.kind === 'tower');
  const first = WORLD.lanes.get(land.lanes[0].gateId)!;
  /** Points every tenth of a cell along every road. */
  const road: Vec[] = stretchesOf(WORLD).flatMap((s) => {
    const n = Math.ceil(Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) * 10);
    return Array.from({ length: n + 1 }, (_, k) => ({ x: s.a.x + ((s.b.x - s.a.x) * k) / n, y: s.a.y + ((s.b.y - s.a.y) * k) / n }));
  });

  /** Points every tenth of a cell along one road. */
  const pointsOf = (gateId: string): Vec[] => {
    const track = WORLD.lanes.get(gateId)!.track;
    return Array.from({ length: Math.floor(track.length * 10) + 1 }, (_, k) => pointAt(track, k / 10));
  };

  it('has no walls: no wall spot, and no lane with a wall', () => {
    expect(land.spots.filter((s) => s.kind === 'wall')).toEqual([]);
    for (const lane of land.lanes) expect(lane.wallSpotId, lane.gateId).toBeUndefined();
    for (const lane of WORLD.lanes.values()) expect(lane.wall).toBeNull();
  });

  it('has nine tower spots, one barracks of each kind, two mines and two mills', () => {
    const count = (kind: string): number => land.spots.filter((s) => s.kind === kind).length;
    expect({ tower: count('tower'), infantry: count('infantry'), archers: count('archers'), mine: count('mine'), mill: count('mill') })
      .toEqual({ tower: 9, infantry: 1, archers: 1, mine: 2, mill: 2 });
  });

  it('is 32×19 with the castle in the middle', () => {
    expect([grid.w, grid.h]).toEqual([32, 19]);
    const c = footprintOf(WORLD, CASTLE_SPOT)!;
    expect(Math.abs(c.x + c.w / 2 - grid.w / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(c.y + c.h / 2 - grid.h / 2)).toBeLessThanOrEqual(1);
  });

  it('opens its first gate, at the north-west, on night 1 and the second on night 2, both on the edge of the land', () => {
    expect(land.gates.map((g) => g.firstNight)).toEqual([1, 2]);
    // The first gate's road is the first lane: whoever shows "the road" shows that one.
    expect(land.lanes.map((l) => l.gateId)).toEqual(land.gates.map((g) => g.id));
    for (const g of land.gates) expect(g.x === 0 || g.y === 0 || g.x === grid.w - 1 || g.y === grid.h - 1, g.id).toBe(true);
    expect(land.gates[0].x).toBeLessThan(grid.w / 2);
    expect(land.gates[0].y).toBeLessThan(grid.h / 2);
  });

  it('has a first road 50 to 70 cells long, and a shorter way from the second gate that joins it and ends as it does', () => {
    expect(first.track.length).toBeGreaterThanOrEqual(50);
    expect(first.track.length).toBeLessThanOrEqual(70);
    const second = WORLD.lanes.get(land.lanes[1].gateId)!;
    expect(second.track.length).toBeLessThan(first.track.length * 0.75);
    // The last two points are the first road's: the stretch they share is one stretch, not two roads side by side.
    expect(second.def.points.slice(-2)).toEqual(first.def.points.slice(-2));
  });

  it('goes back and forth: its long stretches run side by side, the next the other way, a strip of grass three cells wide or more between them', () => {
    const long = stretchesOf(WORLD).filter((s) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) >= 8);
    expect(long.length).toBeGreaterThanOrEqual(3);
    let pairs = 0;
    for (const [i, s] of long.entries()) {
      for (const t of long.slice(i + 1)) {
        // Both run along the rows here; the part of the columns they both have, and the rows between.
        if (s.a.y !== s.b.y || t.a.y !== t.b.y) continue;
        const both = Math.min(Math.max(s.a.x, s.b.x), Math.max(t.a.x, t.b.x)) - Math.max(Math.min(s.a.x, s.b.x), Math.min(t.a.x, t.b.x));
        if (both <= 0) continue;
        pairs += 1;
        expect(Math.abs(s.a.y - t.a.y) - 1, `${s.id} and ${t.id}`).toBeGreaterThanOrEqual(3);
      }
    }
    expect(pairs).toBeGreaterThanOrEqual(2);
    // The first road turns back at least twice.
    const dirs = first.def.points.slice(1).map((p, i) => Math.sign(p.x - first.def.points[i].x)).filter((d) => d !== 0);
    expect(dirs.filter((d, i) => i > 0 && d !== dirs[i - 1]).length).toBeGreaterThanOrEqual(2);
  });

  it(`keeps every spot ${CLEAR} cells or more from the middle of every road: a tower by the road stops a pack`, () => {
    for (const s of land.spots) {
      for (const c of cellsOf(footprintOf(WORLD, s.id)!)) {
        const nearest = Math.min(...road.map((p) => distToRect(p, { x: c.x, y: c.y, w: 1, h: 1 })));
        expect(nearest, s.id).toBeGreaterThanOrEqual(CLEAR);
      }
    }
  });

  // Plan 33: every tower spot has a part of its own by where it stands. Reach is measured as a tower
  // measures it — from the walls to the enemy's edge — and a pack walks up to 0.72 of a cell off the
  // middle of the road: a tar tower of radius 2.5 has the road's middle within 2.8.
  const variants = CONTENT.buildings.tower.variants;
  const tarAura = variants.find((v) => v.id === 'tartower')!.aura!;
  // Plan 33's radius of the tar tower on a land of the march; the content takes it in its fourth step.
  const TAR = 2.5 + 0.3;
  expect(tarAura.march?.radius ?? 2.5).toBe(2.5);
  const ARROWS = variants.find((v) => v.id === 'arrowtower')!.attack!.range;
  const CATAPULT = variants.find((v) => v.id === 'catapult')!.attack!;
  const plan = towerPlan(WORLD);
  const of = (variant: string): string[] => towers.filter((t) => plan[t.id] === variant).map((t) => t.id);
  /** The places along a lane, every tenth of a cell, that a spot has within this much of its walls. */
  const along = (gateId: string, spotId: string, radius: number): number[] => {
    const track = WORLD.lanes.get(gateId)!.track, rect = footprintOf(WORLD, spotId)!;
    const out: number[] = [];
    for (let d = 0; d <= track.length; d += 0.1) if (distToRect(pointAt(track, d), rect) <= radius) out.push(d);
    return out;
  };

  it('lets no tower spot have the road within a tar tower\'s reach twice: what it has of a road is one piece of the way, however the road bends round it', () => {
    for (const t of towers) {
      for (const lane of land.lanes) {
        const d = along(lane.gateId, t.id, TAR);
        for (let i = 1; i < d.length; i += 1) expect(d[i] - d[i - 1], `${t.id} on ${lane.gateId} at ${d[i].toFixed(1)}`).toBeLessThan(0.15);
      }
    }
  });

  it('has three places for tar, each inside a turn with thirteen cells of road round it, and no two of them with the same piece of road', () => {
    expect(of('tartower')).toHaveLength(3);
    for (const id of of('tartower')) {
      expect(reachOf(WORLD, id, TAR).length, id).toBe(3);
      expect(roadWithin(WORLD, id, TAR), id).toBeGreaterThanOrEqual(13);
    }
    // The tower of the first turn shares nothing; the two of the last turns share the stretch they both stand by, where the roads are one.
    const shared = of('tartower').flatMap((a, i) => of('tartower').slice(i + 1).filter((b) => sharesRoad(reachOf(WORLD, a, TAR), reachOf(WORLD, b, TAR))).map((b) => `${a} ${b}`));
    expect(shared).toEqual(['T4 T6']);
    const both = reachOf(WORLD, 'T4', TAR).map((x) => x.id).filter((id) => reachOf(WORLD, 'T6', TAR).some((y) => y.id === id));
    expect(both).toEqual([stretchesOf(WORLD).find((x) => x.b.x === first.def.points.at(-1)!.x && x.b.y === first.def.points.at(-1)!.y)!.id]);
    // Between them the road is long and no tar reaches it: less than half of either road is anybody's.
    for (const lane of land.lanes) {
      const covered = new Set(of('tartower').flatMap((id) => along(lane.gateId, id, TAR).map((d) => Math.round(d * 10))));
      expect(covered.size / 10 / WORLD.lanes.get(lane.gateId)!.track.length, lane.gateId).toBeLessThan(0.5);
    }
  });

  it('has three places for a catapult: out of tar\'s reach of any road, beyond its own least distance, and the road nearest to each is one a tar tower slows', () => {
    expect(of('catapult')).toHaveLength(3);
    for (const id of of('catapult')) {
      const rect = footprintOf(WORLD, id)!;
      const middle = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
      const nearest = Math.min(...road.map((p) => distToRect(p, rect)));
      expect(nearest, id).toBeGreaterThanOrEqual(3);
      expect(nearest, id).toBeLessThanOrEqual(5);
      // The nearest points of the road: one of them at least is within a tar tower's reach, and all are thrown at.
      const near = road.filter((p) => distToRect(p, rect) <= nearest + 0.05);
      expect(near.some((p) => of('tartower').some((tar) => distToRect(p, footprintOf(WORLD, tar)!) <= TAR)), id).toBe(true);
      for (const p of near) expect(Math.hypot(p.x - middle.x, p.y - middle.y), id).toBeGreaterThanOrEqual(CATAPULT.minRange!);
    }
  });

  it('gives every road a place within tar\'s reach and a place three to five cells off, and every turn two places or more that shoot at its road', () => {
    for (const lane of land.lanes) {
      expect(towers.some((t) => along(lane.gateId, t.id, TAR).length > 0), lane.gateId).toBe(true);
      const off = (t: { id: string }): number => Math.min(...pointsOf(lane.gateId).map((p) => distToRect(p, footprintOf(WORLD, t.id)!)));
      expect(towers.some((t) => off(t) >= 3 && off(t) <= 5), lane.gateId).toBe(true);
    }
    for (const tar of of('tartower')) {
      const slowed = road.filter((p) => distToRect(p, footprintOf(WORLD, tar)!) <= TAR);
      const shooters = towers.filter((t) => t.id !== tar && slowed.some((p) => distToRect(p, footprintOf(WORLD, t.id)!) <= ARROWS));
      expect(shooters.length, `${tar}: ${shooters.map((t) => t.id).join(' ')}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('gives those that fly a way of their own from each gate straight to the castle, and two places by the castle that have its end within an arrow\'s range', () => {
    const castle = footprintOf(WORLD, CASTLE_SPOT)!;
    for (const lane of land.lanes) {
      const flight = lane.flight!;
      expect(flight, lane.gateId).toHaveLength(2);
      expect(flight[0]).toEqual(lane.points[0]);
      expect(distToRect(flight[1], castle), lane.gateId).toBe(0);
      expect(WORLD.flights.get(lane.gateId)!.track.length).toBeLessThan(WORLD.lanes.get(lane.gateId)!.track.length * 0.6);
      // One that flies bites the castle for a third of a minute: whoever has the castle's walls and the way's end within range shoots all that time.
      const corners = [{ x: castle.x, y: castle.y }, { x: castle.x + castle.w, y: castle.y }, { x: castle.x, y: castle.y + castle.h }, { x: castle.x + castle.w, y: castle.y + castle.h }];
      const cover = of('arrowtower').filter((id) => [...corners, flight[1]].every((p) => distToRect(p, footprintOf(WORLD, id)!) <= ARROWS));
      expect(cover.length, `${lane.gateId}: ${cover.join(' ')}`).toBeGreaterThanOrEqual(2);
    }
    for (const other of Object.values(CONTENT.lands)) if (other.id !== land.id) for (const lane of other.lanes) expect(lane.flight, other.id).toBeUndefined();
  });

  it('has a place for each kind of tower: the plan of towers by the spots names all three', () => {
    expect(Object.keys(plan).sort()).toEqual(towers.map((t) => t.id).sort());
    for (const variant of ['tartower', 'catapult', 'arrowtower']) expect(of(variant).length, variant).toBe(3);
  });

  it('lets the king walk to every spot from where he starts', () => {
    const taken = new Set([...land.spots.map((s) => s.id), CASTLE_SPOT].flatMap((id) => cellsOf(footprintOf(WORLD, id)!)).map((c) => cellIndex(grid, c.x, c.y)));
    const reached = flood(grid, [{ x: Math.floor(land.kingStart.x), y: Math.floor(land.kingStart.y) }], taken);
    for (const s of land.spots) {
      const beside = cellsOf(footprintOf(WORLD, s.id)!).flatMap((c) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })));
      expect(beside.some((c) => c.x >= 0 && c.y >= 0 && c.x < grid.w && c.y < grid.h && reached[cellIndex(grid, c.x, c.y)] === 1), s.id).toBe(true);
    }
  });

  it('keeps its scenery out of the play: a river along the bottom, and rock two cells or more from every road, spot and gate', () => {
    expect(land.cells.at(-1)).toBe('~'.repeat(grid.w));
    const rocks: Vec[] = [];
    land.cells.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') rocks.push({ x, y }); }));
    expect(rocks.length).toBeGreaterThanOrEqual(25);
    expect(rocks.length).toBeLessThanOrEqual(40);
    for (const r of rocks) {
      const cell = { x: r.x, y: r.y, w: 1, h: 1 };
      const at = `rock ${r.x},${r.y}`;
      expect(Math.min(...road.map((p) => distToRect(p, cell))), at).toBeGreaterThanOrEqual(2);
      // Between the nearest edges of the two blocks of cells.
      const gap = (o: { x: number; y: number; w: number; h: number }): number =>
        Math.hypot(Math.max(o.x - (r.x + 1), r.x - (o.x + o.w), 0), Math.max(o.y - (r.y + 1), r.y - (o.y + o.h), 0));
      for (const s of land.spots) expect(gap(footprintOf(WORLD, s.id)!), `${at} from ${s.id}`).toBeGreaterThanOrEqual(2);
      expect(gap(footprintOf(WORLD, CASTLE_SPOT)!), at).toBeGreaterThanOrEqual(2);
      for (const g of land.gates) expect(gap({ x: g.x, y: g.y, w: 1, h: 1 }), `${at} from ${g.id}`).toBeGreaterThanOrEqual(2);
      // Never between two stretches: not in a strip of grass with the road on both sides of it.
      const above = road.some((p) => Math.abs(p.x - (r.x + 0.5)) < 0.5 && p.y < r.y), below = road.some((p) => Math.abs(p.x - (r.x + 0.5)) < 0.5 && p.y > r.y + 1);
      const left = road.some((p) => Math.abs(p.y - (r.y + 0.5)) < 0.5 && p.x < r.x), right = road.some((p) => Math.abs(p.y - (r.y + 0.5)) < 0.5 && p.x > r.x + 1);
      expect((above && below) || (left && right), at).toBe(false);
    }
  });

  it('opens the tar tower by itself, whatever the loadout', () => {
    expect(land.opens).toEqual(['tartower']);
    for (const perks of [[], CONTENT.economy.defaultLoadout!.perks]) {
      const state = createGame(WORLD, { seed: 1, loadout: { perks: [...perks], mutations: [] } });
      expect(allowedVariants(state, WORLD, 'tower').map((v) => v.id)).toEqual(['arrowtower', 'catapult', 'tartower']);
    }
    const elsewhere = createWorld(CONTENT, 'greenford');
    expect(allowedVariants(createGame(elsewhere, { seed: 1 }), elsewhere, 'tower').map((v) => v.id)).toEqual(['arrowtower', 'catapult']);
  });

  it('names the perks that change nothing on it, each a perk of the game', () => {
    expect(land.idle!.length).toBeGreaterThan(0);
    for (const id of land.idle!) expect(Object.hasOwn(CONTENT.mods, id), id).toBe(true);
    expect(new Set(land.idle).size).toBe(land.idle!.length);
    // The one about buildings being struck. «Резерв» is not among them since the holding (plan 32): a soldier
    // who holds is struck; the three perks of the towers' group have a form of their own here (`ModDef.march`).
    expect([...land.idle!].sort()).toEqual(['unbreakable']);
  });

  it('has the holding: blades with hands, both barracks spots taking either kind, and the times of a hold', () => {
    expect(land.pinning).toBe(true);
    expect(Object.values(CONTENT.lands).filter((l) => l.pinning).map((l) => l.id)).toEqual(['serpentine']);
    const u = CONTENT.units;
    expect([u.spearman.pins, u.shieldbearer.pins, u.knight.pins, u.berserker.pins]).toEqual([2, 4, 2, 2]);
    for (const id of ['bowman', 'crossbowman', 'infiltrator', 'mage', 'cleric', 'king']) expect(u[id]?.pins, id).toBeUndefined();
    expect([u.marauder.pinCost, u.hound.pinCost, u.armored.pinCost, u.ram.pinCost, u.brute.pinCost, u.chief.pinCost]).toEqual([undefined, undefined, undefined, 2, 2, 3]);
    expect([u.marauder.pinReach, u.hound.pinReach, u.armored.pinReach, u.ram.pinReach, u.brute.pinReach, u.chief.pinReach]).toEqual([1.5, 0.5, 1.5, 1.5, 1.5, undefined]);
    expect(CONTENT.combat).toMatchObject({ pinRestSec: 1, pinMaxSec: 8, pinFreeSec: 3, pinIdleSec: 2, holdLeash: 1.5 });
    // A hound is held by spearmen only; everybody else by whoever has hands.
    for (const e of Object.values(u).filter((x) => x.side === 'enemy')) expect(e.pinOnlyBy, e.id).toEqual(e.id === 'hound' ? ['spearman'] : undefined);
    const spot = (id: string) => land.spots.find((s) => s.id === id)!;
    expect([spot('BI1').kind, spot('BI1').also, spot('BA1').kind, spot('BA1').also]).toEqual(['infantry', ['archers'], 'archers', ['infantry']]);
    for (const other of Object.values(CONTENT.lands)) if (other.id !== land.id) for (const s of other.spots) expect(s.also, `${other.id} ${s.id}`).toBeUndefined();
  });
});
