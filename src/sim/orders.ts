/**
 * Orders to squads: hold a point, follow the king, go back to the barracks. An order changes where
 * the squad's post is; the soldiers get there by themselves.
 */
import { standsBehind, type Vec } from './defs';
import { buildingAt } from './buildings';
import type { Reject } from './commands';
import type { Frame } from './frame';
import { dist, leftAt, project } from './geometry';
import { kingOf } from './king';
import { nearestFreeCell } from './movement';
import { squadOf } from './rules';
import { variantOf } from './buildings';
import { defaultPost, isOpen, soldiersOf } from './squads';
import { emit, type GameState, type SquadMode, type SquadState } from './state';
import type { World } from './world';

/** The posts of the squads of one row lie this far apart across the road, and the row of the shooters this far behind that of the blades. */
const ROW = 1.6;
/** No two squads of one order stand nearer to each other than this: a squad of four takes 0.7 of a cell each way. */
export const APART = 1.5;
/** Where the squads of a row stand across the road, squad by squad, in units of `ROW`: the middle first. */
const ACROSS: readonly number[] = [0, 1, -1, 2, -2];
/** Where the posts of the squads that follow the king lie around him, squad by squad. He is not inside any of them. */
const AROUND_KING: readonly Vec[] = [{ x: 0, y: 1.3 }, { x: 0, y: -1.3 }, { x: 1.7, y: 0 }, { x: -1.7, y: 0 }];

/** Whether one of the player's units may stand at the point. */
function open(world: World, frame: Frame, x: number, y: number): boolean {
  const cx = Math.floor(x), cy = Math.floor(y);
  return cx >= 0 && cy >= 0 && cx < world.grid.w && cy < world.grid.h && frame.solidAlly[cy * world.grid.w + cx] === 0;
}

/** Whether the straight way from one point to another lies over open ground, once it has left the cell it starts in. */
function clearWay(world: World, from: Vec, to: Vec): boolean {
  const n = Math.max(1, Math.ceil(dist(from, to) / 0.25));
  for (let i = 1; i <= n; i += 1) {
    const x = from.x + ((to.x - from.x) * i) / n, y = from.y + ((to.y - from.y) * i) / n;
    if (Math.floor(x) === Math.floor(from.x) && Math.floor(y) === Math.floor(from.y)) continue;
    if (!isOpen(world, x, y)) return false;
  }
  return true;
}

/**
 * A place beside a point: the point shifted by the first of the offsets, tried from `first` on, that
 * can be walked to straight over open ground; the point itself when there is none. A place across a
 * rock, a hedge or a wall from the point is not beside it.
 */
function beside(world: World, p: Vec, offsets: readonly Vec[], first: number): Vec {
  for (let k = 0; k < offsets.length; k += 1) {
    const o = offsets[(first + k) % offsets.length];
    const q = { x: p.x + o.x, y: p.y + o.y };
    if (clearWay(world, p, q)) return q;
  }
  return { x: p.x, y: p.y };
}

/**
 * The middle of the open cell nearest to a point; of several as near, the one nearest to the castle.
 * A squad sent to a pass stands behind the wall, not in it.
 */
function nearestOpen(world: World, p: Vec): Vec | null {
  const { w, h } = world.grid;
  const c = world.land.castle;
  const castle = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
  let best: Vec | null = null, bestD = Infinity, bestC = Infinity;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const q = { x: x + 0.5, y: y + 0.5 };
      if (!isOpen(world, q.x, q.y)) continue;
      const d = dist(p, q), toCastle = dist(castle, q);
      if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && toCastle < bestC)) { best = q; bestD = d; bestC = toCastle; }
    }
  }
  return best;
}

/**
 * The squads an order names, or the reason it is refused: every one must be the squad of a barracks,
 * and none may be named twice. Soldiers that belong to no barracks take no orders.
 */
function named(state: GameState, world: World, spotIds: unknown): SquadState[] | Reject {
  if (state.phase !== 'day' && state.phase !== 'night') return 'wrong-phase';
  if (!Array.isArray(spotIds) || spotIds.length === 0 || new Set(spotIds).size !== spotIds.length) return 'unknown-squad';
  const out: SquadState[] = [];
  for (const id of spotIds) {
    if (typeof id !== 'string' || !world.spots.has(id) || !Object.hasOwn(state.squads, id)) return 'unknown-squad';
    out.push(state.squads[id]);
  }
  return out;
}

/**
 * The player's word comes before the mop-up's: a squad that was out after the night's last enemy
 * (`mopup.ts`) and is told anything forgets the sortie, and is not sent out again this night.
 */
function called(squad: SquadState): void {
  if (!squad.sortie) return;
  delete squad.sortie;
  squad.stay = true;
}

function announce(state: GameState, spotIds: readonly string[]): void {
  for (const spotId of spotIds) {
    const s = state.squads[spotId];
    emit(state, { type: 'squadOrdered', spotId, mode: s.mode, x: s.post.x, y: s.post.y });
  }
}

/**
 * Sends squads to hold a point. A point on a wall or on a spot for a building is taken for the open
 * cell nearest to it. Several squads sent together stand in rows across the road there.
 */
export function holdAt(state: GameState, world: World, frame: Frame, spotIds: readonly string[], x: number, y: number): Reject | null {
  const squads = named(state, world, spotIds);
  if (typeof squads === 'string') return squads;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !open(world, frame, x, y)) return 'bad-point';
  const point = isOpen(world, x, y) ? { x, y } : nearestOpen(world, { x, y });
  if (!point) return 'bad-point';
  // Squads sent together form up across the nearest road, facing the gate the enemy comes from by
  // it: the blades in the front row, at the point, the shooters in a row behind them. With no blades
  // among them the shooters take the front row.
  const { ahead, left } = facing(world, point);
  const shooters = spotIds.map((id) => shootsAt(state, world, id));
  const rear = shooters.some((x) => !x);
  const taken: Vec[] = [];
  // The blades choose first, in the order they were named, then the shooters: a shooter never takes
  // a blade's place in the front row.
  const order = squads.map((_, i) => i).sort((i, j) => Number(shooters[i] && rear) - Number(shooters[j] && rear) || i - j);
  for (const i of order) {
    const row = shooters[i] && rear ? 1 : 0;
    const post = freePlace(world, point, ahead, left, row, taken);
    taken.push(post);
    squads[i].mode = 'hold';
    squads[i].post = post;
    called(squads[i]);
  }
  announce(state, spotIds);
  return null;
}

/**
 * A place for one more squad of an order: the first free one of its row — the middle, then to the
 * left and to the right of it — then of the rows behind that one, then of the rows before it, and
 * when a rock, a hedge, a wall or a spot for a building leaves none of those, the open cell nearest
 * to the point. A place is free when the straight way to it from the point is open, the squad's four
 * places round it are open ground and no squad of the order stands within `APART` of it. The first
 * squad of the front row stands at the point itself. Only on a land with no such ground at all do two squads share
 * the point.
 */
function freePlace(world: World, point: Vec, ahead: Vec, left: Vec, row: number, taken: readonly Vec[]): Vec {
  // Room for the whole squad: the four places round the post are open ground too, or a soldier whose
  // place is not would be given another, and that may be beside the next squad's.
  const half = world.content.combat.squadSpacing / 2;
  const room = (q: Vec): boolean => [-half, half].every((dx) => [-half, half].every((dy) => isOpen(world, q.x + dx, q.y + dy)));
  const free = (q: Vec, reach: boolean, whole = true): boolean =>
    isOpen(world, q.x, q.y) && (!whole || room(q)) && (!reach || clearWay(world, point, q)) && taken.every((p) => dist(p, q) >= APART - 1e-9);
  // A squad sent alone stands where it is told, as it always did.
  if (taken.length === 0 && row === 0) return { x: point.x, y: point.y };
  for (const r of [row, row + 1, row + 2, ...Array.from({ length: row }, (_, k) => row - 1 - k), -1]) {
    for (const k of ACROSS) {
      const q = { x: point.x + left.x * k * ROW - ahead.x * r * ROW, y: point.y + left.y * k * ROW - ahead.y * r * ROW };
      if (free(q, true)) return q;
    }
  }
  // The middles of the open cells, the nearest to the point first; of those as near, the upper and then the left one.
  const { w, h } = world.grid;
  for (const [reach, whole] of [[true, true], [false, true], [false, false]] as const) {
    let best: Vec | null = null, bestD = Infinity;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const q = { x: x + 0.5, y: y + 0.5 };
        const d = dist(point, q);
        if (d < bestD - 1e-9 && free(q, reach, whole)) { best = q; bestD = d; }
      }
    }
    if (best) return best;
  }
  return { x: point.x, y: point.y };
}

/** Whether the squad of a barracks shoots. */
function shootsAt(state: GameState, world: World, spotId: string): boolean {
  const b = buildingAt(state, spotId);
  const squad = b ? variantOf(world, b)?.squad : undefined;
  return squad !== undefined && standsBehind(world.content.units[squad.unit].attack);
}

/** Which way the enemy comes from at a point, and what is to the left across the road there: by the lane that passes nearest. */
function facing(world: World, p: Vec): { ahead: Vec; left: Vec } {
  let best: { ahead: Vec; left: Vec } = { ahead: { x: 1, y: 0 }, left: { x: 0, y: -1 } }, bestD = Infinity;
  for (const lane of world.lanes.values()) {
    const at = project(lane.track, p);
    if (at.distance >= bestD) continue;
    // The lane runs from its gate to the castle; its left is (dy, −dx) of that way.
    const l = leftAt(lane.track, at.d);
    best = { ahead: { x: l.y, y: -l.x }, left: l };
    bestD = at.distance;
  }
  return best;
}

/** Tells squads to follow the king. While he is down their posts stay where he fell. */
export function followKing(state: GameState, world: World, spotIds: readonly string[]): Reject | null {
  const squads = named(state, world, spotIds);
  if (typeof squads === 'string') return squads;
  if (!world.content.king) return 'king-down';
  for (const s of squads) { s.mode = 'follow'; called(s); }
  keepUp(state, world);
  announce(state, spotIds);
  return null;
}

/** Sends squads back to their barracks. */
export function goHome(state: GameState, world: World, spotIds: readonly string[]): Reject | null {
  const squads = named(state, world, spotIds);
  if (typeof squads === 'string') return squads;
  squads.forEach((s, i) => {
    s.mode = 'hold';
    s.post = defaultPost(state, world, spotIds[i]);
    called(s);
  });
  announce(state, spotIds);
  return null;
}

/** Moves the posts of the squads that follow the king to where he is now. */
export function keepUp(state: GameState, world: World): void {
  const king = kingOf(state);
  if (!king) return;
  let i = 0;
  // In the order of the land's spots, so that a loaded battle places them as the saved one did.
  for (const spot of world.land.spots) {
    const s = Object.hasOwn(state.squads, spot.id) ? state.squads[spot.id] : undefined;
    if (s?.mode !== 'follow') continue;
    s.post = beside(world, king, AROUND_KING, i % AROUND_KING.length);
    i += 1;
  }
}

/** Moves a post that a building now stands on to the middle of the nearest open cell. */
export function settlePosts(state: GameState, world: World, frame: Frame): void {
  for (const s of Object.values(state.squads)) {
    if (!open(world, frame, s.post.x, s.post.y)) s.post = nearestFreeCell(world, frame, s.post) ?? s.post;
  }
}

/** What the squad panel shows about a squad. */
export interface SquadReport {
  /** The kind of its soldiers. */
  unit: string;
  /** How many soldiers it has when whole, and how many stand now. */
  size: number;
  alive: number;
  mode: SquadMode;
  /** Whether any of its soldiers has an enemy to deal with. */
  fighting: boolean;
}

/** The report on the squad of a barracks, or null when the barracks has no squad on the field. */
export function squadReport(state: GameState, world: World, spotId: string): SquadReport | null {
  const b = buildingAt(state, spotId);
  const squad = b && !b.ruined ? squadOf(state, world, b) : null;
  if (!squad || !Object.hasOwn(state.squads, spotId)) return null;
  const soldiers = soldiersOf(state, spotId);
  return {
    unit: squad.unit.id,
    size: squad.size,
    alive: soldiers.length,
    mode: state.squads[spotId].mode,
    fighting: soldiers.some((u) => u.soldier!.targetUnit !== null),
  };
}
