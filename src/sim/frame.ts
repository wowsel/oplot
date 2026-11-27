/**
 * What the units need to know about the ground, worked out from the set of standing buildings and
 * kept until that set changes. It is a pure function of the land and of that set, so keeping it
 * changes nothing about how a night plays out, and battles that share a world may share it.
 */
import { buildingsInOrder, isStanding } from './buildings';
import { distanceField } from './fields';
import { cellIndex } from './grid';
import type { GameState } from './state';
import { cellsOf, footprintOf, type World } from './world';

export interface Frame {
  /** 1 where an enemy cannot stand: terrain and standing buildings, walls included. */
  solid: Uint8Array;
  /** 1 where the player's units cannot stand: the same, except that they walk through their own walls. */
  solidAlly: Uint8Array;
  /** What it costs one of the player's units to plan a step into each cell: 1, or Infinity where it cannot go. */
  costAlly: Float32Array;
  /** What it costs an enemy to plan a step into each cell: Infinity where it cannot go, extra through a standing wall. */
  cost: Float32Array;
  /** Standing walls by cell. */
  wallAt: Map<number, string>;
  /** Distances for walking up to a building, by spot id, and to a cell, by its index; worked out on first use. */
  spotFields: Map<string, Float64Array>;
  cellFields: Map<number, Float64Array>;
  /** The same for the player's units walking to a cell. */
  allyFields: Map<number, Float64Array>;
}

/** The last frame built for each world, with the set of standing buildings it was built for. */
const kept = new WeakMap<World, { key: string; frame: Frame }>();

export function frameOf(state: GameState, world: World): Frame {
  const standing = buildingsInOrder(state, world).filter(isStanding);
  const key = standing.map((b) => b.spotId).join(',');
  const last = kept.get(world);
  if (last && last.key === key) return last.frame;

  const { grid } = world;
  const solid = Uint8Array.from(grid.blocked);
  const solidAlly = Uint8Array.from(grid.blocked);
  const cost = new Float32Array(grid.w * grid.h);
  for (let i = 0; i < cost.length; i += 1) cost[i] = grid.blocked[i] ? Infinity : 1;
  const wallAt = new Map<number, string>();
  for (const b of standing) {
    for (const c of cellsOf(footprintOf(world, b.spotId)!)) {
      const i = cellIndex(grid, c.x, c.y);
      solid[i] = 1;
      if (b.kind === 'wall') {
        cost[i] = 1 + world.content.combat.wallPathCost;
        wallAt.set(i, b.spotId);
      } else {
        cost[i] = Infinity;
        solidAlly[i] = 1;
      }
    }
  }
  const costAlly = Float32Array.from(solidAlly, (v) => (v ? Infinity : 1));
  const frame: Frame = { solid, solidAlly, costAlly, cost, wallAt, spotFields: new Map(), cellFields: new Map(), allyFields: new Map() };
  kept.set(world, { key, frame });
  return frame;
}

/** Throws the kept frame away; the next `frameOf` builds it again. Nothing in a battle may depend on this. */
export function forgetFrame(world: World): void {
  kept.delete(world);
}

/** Distances for walking up to a building (or the castle). */
export function fieldToSpot(world: World, frame: Frame, spotId: string): Float64Array {
  let field = frame.spotFields.get(spotId);
  if (!field) {
    const goals = cellsOf(footprintOf(world, spotId)!).map((c) => cellIndex(world.grid, c.x, c.y));
    field = distanceField(world.grid.w, world.grid.h, frame.cost, goals);
    frame.spotFields.set(spotId, field);
  }
  return field;
}

/** Distances for walking to a cell. */
export function fieldToCell(world: World, frame: Frame, cell: number): Float64Array {
  let field = frame.cellFields.get(cell);
  if (!field) {
    field = distanceField(world.grid.w, world.grid.h, frame.cost, [cell]);
    frame.cellFields.set(cell, field);
  }
  return field;
}

/** Distances for one of the player's units walking to a cell: through its own walls, round everything else. */
export function fieldToCellAlly(world: World, frame: Frame, cell: number): Float64Array {
  let field = frame.allyFields.get(cell);
  if (!field) {
    field = distanceField(world.grid.w, world.grid.h, frame.costAlly, [cell]);
    frame.allyFields.set(cell, field);
  }
  return field;
}

/**
 * Whether a standing wall lies between two points. A blade does not reach through it; an arrow flies
 * over. Those who stand in the wall's own cells, as in a gateway, are not behind it.
 */
export function wallBetween(world: World, frame: Frame, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  if (frame.wallAt.size === 0) return false;
  const { grid } = world;
  const from = cellIndex(grid, Math.floor(a.x), Math.floor(a.y)), to = cellIndex(grid, Math.floor(b.x), Math.floor(b.y));
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.2));
  for (let i = 1; i < n; i += 1) {
    const c = cellIndex(grid, Math.floor(a.x + ((b.x - a.x) * i) / n), Math.floor(a.y + ((b.y - a.y) * i) / n));
    if (c !== from && c !== to && frame.wallAt.has(c)) return true;
  }
  return false;
}
