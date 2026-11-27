/**
 * Squads: the soldiers a barracks keeps. A squad has a post on the field; its soldiers stand around
 * the post, one to a slot, and are back in full number and health every morning.
 */
import { CASTLE_SPOT, standsBehind, type Vec } from './defs';
import { buildingAt, buildingsInOrder, isStanding, variantOf } from './buildings';
import { project } from './geometry';
import { cellIndex } from './grid';
import type { ActiveMod } from './mods/active';
import { squadOf } from './rules';
import type { GameState, UnitState } from './state';
import { unitById } from './units';
import { cellsOf, centreOf, footprintOf, type World } from './world';

/** Where the soldiers of a squad stand around its post, slot by slot, in units of the spacing between them. */
const SLOTS: readonly Vec[] = [
  { x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: -0.5, y: 0.5 }, { x: 0.5, y: 0.5 },
  { x: -1.5, y: 0 }, { x: 1.5, y: 0 }, { x: 0, y: -1.5 }, { x: 0, y: 1.5 },
];
/** The most soldiers a squad may ever have. */
export const SQUAD_SLOTS = SLOTS.length;

/**
 * The id of the soldier in a slot of a barracks' squad. Soldiers have negative ids, the same through
 * the whole battle: the king is 0 and the enemies are numbered from 1 every night. Ids below those of
 * the land's last spot are free for soldiers that belong to no barracks.
 */
export function soldierId(world: World, spotId: string, slot: number): number {
  const index = world.land.spots.findIndex((s) => s.id === spotId);
  if (index < 0 || !(slot >= 0 && slot < SQUAD_SLOTS)) throw new Error(`no soldier ${slot} at ${spotId}`);
  return -(1 + index * SQUAD_SLOTS + slot);
}

const openGround = new WeakMap<World, Uint8Array>();

/** The cells of a land where a soldier may be told to stand: no rock or water, and nothing may ever be built there. */
function open(world: World): Uint8Array {
  let cells = openGround.get(world);
  if (!cells) {
    const { grid, land } = world;
    cells = Uint8Array.from(grid.blocked, (v) => (v ? 0 : 1));
    for (const id of [...land.spots.map((s) => s.id), CASTLE_SPOT]) {
      for (const c of cellsOf(footprintOf(world, id)!)) cells[cellIndex(grid, c.x, c.y)] = 0;
    }
    openGround.set(world, cells);
  }
  return cells;
}

/** Whether a point lies on open ground: inside the land, not on rock or water, and not where something may be built. */
export function isOpen(world: World, x: number, y: number): boolean {
  const { w, h } = world.grid;
  const cx = Math.floor(x), cy = Math.floor(y);
  return cx >= 0 && cy >= 0 && cx < w && cy < h && open(world)[cy * w + cx] === 1;
}

/**
 * Where a squad stands until told otherwise: an open cell beside its barracks. Soldiers with blades
 * take the one nearest to a lane, to meet the enemy; soldiers who shoot take the one furthest from
 * every lane, to shoot from behind their barracks.
 */
export function defaultPost(state: GameState, world: World, spotId: string): Vec {
  const r = footprintOf(world, spotId)!;
  const b = buildingAt(state, spotId);
  const squad = b ? variantOf(world, b)?.squad : undefined;
  const shooters = squad !== undefined && standsBehind(world.content.units[squad.unit].attack);
  let best = centreOf(r), bestScore = Infinity;
  for (let y = r.y - 1; y <= r.y + r.h; y += 1) {
    for (let x = r.x - 1; x <= r.x + r.w; x += 1) {
      if (!isOpen(world, x, y)) continue;
      const p = { x: x + 0.5, y: y + 0.5 };
      let d = Infinity;
      for (const lane of world.lanes.values()) d = Math.min(d, project(lane.track, p).distance);
      // Nearer is better for blades, further for shooters.
      const score = shooters ? -d : d;
      if (score < bestScore) { best = p; bestScore = score; }
    }
  }
  return best;
}

/**
 * Where the soldier of a slot stands. The places around the post are taken in their order, leaving
 * out those that are not open ground: a soldier is never told to stand where a wall may rise. With
 * fewer places than soldiers some share one, and with none everybody stands on the post.
 */
export function slotPoint(world: World, post: Vec, slot: number): Vec {
  const { squadSpacing } = world.content.combat;
  const places: Vec[] = [];
  for (const at of SLOTS) {
    const p = { x: post.x + at.x * squadSpacing, y: post.y + at.y * squadSpacing };
    if (isOpen(world, p.x, p.y)) places.push(p);
  }
  return places.length === 0 ? post : places[slot % places.length];
}

/** Puts the soldier of a slot on the field, at its place by the post, with nothing yet of its numbers. */
function enlist(state: GameState, world: World, spotId: string, slot: number, kind: string): UnitState {
  const at = slotPoint(world, state.squads[spotId].post, slot);
  const u: UnitState = {
    id: soldierId(world, spotId, slot), kind, side: 'ally', x: at.x, y: at.y, hp: 0, maxHp: 0, speed: 0, damage: 0,
    cooldown: 0, attacking: false, effects: [], enemy: null, soldier: { squad: spotId, slot, targetUnit: null },
  };
  state.units.push(u);
  return u;
}

/**
 * Brings every squad to full number and health, with the numbers its barracks gives it now. A soldier
 * still on the field stays where it is; one that is missing appears at its place by the post. A squad
 * whose barracks lies in ruins is off the field. Soldiers that belong to no barracks are left alone.
 */
export function muster(state: GameState, world: World): void {
  const present = new Set<number>();
  for (const b of buildingsInOrder(state, world)) {
    const squad = b.ruined ? null : squadOf(state, world, b);
    if (!squad) continue;
    // A new squad begins as its variant says; in a game without a king there is nobody to follow.
    state.squads[b.spotId] ??= { post: defaultPost(state, world, b.spotId), mode: world.content.king ? variantOf(world, b)?.squad?.mode ?? 'hold' : 'hold' };
    for (let slot = 0; slot < Math.min(squad.size, SQUAD_SLOTS); slot += 1) {
      const id = soldierId(world, b.spotId, slot);
      present.add(id);
      const u = unitById(state, id) ?? enlist(state, world, b.spotId, slot, squad.unit.id);
      u.maxHp = squad.maxHp;
      u.hp = squad.maxHp;
      u.speed = squad.speed;
      u.damage = squad.damage;
      u.cooldown = 0;
      u.attacking = false;
      u.effects = [];
      u.soldier!.targetUnit = null;
      // Only a soldier whose weapon counts its shots has the field: nobody else is touched.
      if (u.soldier!.shots !== undefined) u.soldier!.shots = 0;
      // He comes to rest anew: at his own place, if it is free now.
      if (u.soldier!.rest !== undefined) delete u.soldier!.rest;
      if (u.soldier!.frenzy !== undefined) { u.soldier!.frenzy = 0; u.soldier!.frenzyIdle = 0; }
    }
  }
  // Soldiers stand in the list of units in the order of their ids, whenever each of them came to the
  // field: a loaded battle then lists them exactly as the saved one did.
  const ofBarracks = (u: UnitState): boolean => u.soldier !== null && world.spots.has(u.soldier.squad);
  const soldiers = state.units.filter((u) => ofBarracks(u) && present.has(u.id)).sort((a, b) => b.id - a.id);
  let next = 0;
  state.units = state.units.filter((u) => !ofBarracks(u) || present.has(u.id)).map((u) => (ofBarracks(u) ? soldiers[next++] : u));
}

/**
 * Puts a soldier of a barracks back on the field before the morning: beside the barracks (not at the
 * squad's post, which may be where the king is), in full health, with the numbers the squad has now.
 * Null when the barracks does not stand, has no squad or no such slot, or the soldier is on the field
 * already, be it as a body with no health.
 */
export function reinforce(state: GameState, world: World, spotId: string, slot: number, mods?: readonly ActiveMod[]): UnitState | null {
  const b = buildingAt(state, spotId);
  if (!b || !isStanding(b) || !state.squads[spotId]) return null;
  const squad = squadOf(state, world, b, mods);
  if (!squad || !Number.isInteger(slot) || slot < 0 || slot >= Math.min(squad.size, SQUAD_SLOTS)) return null;
  if (unitById(state, soldierId(world, spotId, slot))) return null;
  const at = slotPoint(world, defaultPost(state, world, spotId), slot);
  const u = enlist(state, world, spotId, slot, squad.unit.id);
  u.x = at.x;
  u.y = at.y;
  u.maxHp = squad.maxHp;
  u.hp = squad.maxHp;
  u.speed = squad.speed;
  u.damage = squad.damage;
  return u;
}

/** The soldiers of a squad on the field, by slot. */
export function soldiersOf(state: GameState, spotId: string): UnitState[] {
  return state.units.filter((u) => u.soldier?.squad === spotId).sort((a, b) => a.soldier!.slot - b.soldier!.slot);
}
