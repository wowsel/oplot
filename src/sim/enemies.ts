/**
 * What each enemy does on a step: whom it goes for, where it wants to move, and whether it strikes.
 * The rules are those of the "whom enemies attack" table of the design, section 6.2.
 */
import type { ActiveMod } from './mods/active';
import { CASTLE_SPOT, type Vec } from './defs';
import { buildingAt, isStanding } from './buildings';
import { hitBuilding } from './damage';
import { downhill } from './fields';
import { fieldToCell, fieldToSpot, type Frame } from './frame';
import { dist, distToRect, leftAt, nearestInRect, pointAt, project } from './geometry';
import { cellIndex, isBlocked } from './grid';
import { KING_ID, NOT_MEASURED, emit, type EnemyMind, type GameState, type UnitState } from './state';
import { TICKS_PER_SECOND, ticks } from './time';
import { pinOf } from './pins';
import { damageUnit, isSheep, isStunned, speedOf, unitById } from './units';
import { centreOf, footprintOf, laneFor, type LaneInfo, type World } from './world';

/** How far ahead along the lane a walking enemy aims. */
const LOOK_AHEAD = 0.75;
/** A walking enemy keeps up with the point it heads for while it is within this distance of it. */
const KEEPS_UP = 1;
/** An enemy shoved ahead of its place along the lane by no more than this is taken to be where it stands. */
const CARRIED = 4;
/** An enemy walking back to its lane has arrived when it is this close to it. */
const BACK_ON_LANE = 0.7;
/** Getting nearer to the goal by less than this does not count as getting on. */
const NEARER = 0.05;
/** Where an enemy wants to be after this step, or null when it stays where it is. */
export type Wish = Vec | null;

function setTarget(m: EnemyMind, spotId: string | null, mode: EnemyMind['mode'], unitId: number | null = null): void {
  m.targetSpot = spotId;
  m.targetUnit = unitId;
  m.mode = mode;
  m.stuckBest = NOT_MEASURED;
  m.stuckTicks = 0;
}

/** A standing building is a valid target; anything else is not. */
function standing(state: GameState, spotId: string): boolean {
  const b = buildingAt(state, spotId);
  return b !== undefined && isStanding(b);
}

/** Whether the way from an enemy to a person is short enough for the enemy to go for that person. */
function withinReach(world: World, frame: Frame, u: UnitState, p: UnitState): boolean {
  const { grid } = world;
  const here = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  return fieldToCell(world, frame, cellIndex(grid, Math.floor(p.x), Math.floor(p.y)))[here] <= world.content.combat.peoplePathMax;
}

/**
 * The king or the soldier an enemy should go for now, if any. Raiders go for the nearest within
 * their sense; a hound only for the one whose blow drew it (`provokedBy`), and no other hurt turns
 * it; a ram for nobody. A raider that already has a building for its target is taken off it by the
 * king alone: a soldier without a taunt who comes near does not save the building. Someone the way to whom is
 * too long — as it is through a standing wall — is left alone: the enemy would turn on the wall and
 * never strike.
 */
function pickPerson(world: World, frame: Frame, people: readonly UnitState[], u: UnitState, m: EnemyMind): UnitState | undefined {
  // A raider that has taken a building leaves it for the king alone; the shieldbearers draw it by their taunt.
  const kingOnly = m.targetSpot !== null;
  const { combat, units } = world.content;
  const behaviour = units[u.kind].behaviour;
  if (behaviour === 'ram' || people.length === 0) return undefined;
  const reachable = (p: UnitState): boolean => withinReach(world, frame, u, p);

  if (behaviour === 'hound') {
    const p = m.provokedBy === null ? undefined : people.find((x) => x.id === m.provokedBy);
    if (!p) { m.provokedBy = null; return undefined; }
    return dist(u, p) <= combat.peopleLeash && reachable(p) ? p : undefined;
  }
  let best: UnitState | undefined, bestD = combat.peopleSense + 1e-9;
  for (const p of people) {
    if (kingOnly && p.id !== KING_ID) continue;
    const d = dist(u, p);
    if (d < bestD && reachable(p)) { best = p; bestD = d; }
  }
  return best;
}

/**
 * The one whose shot drew the enemy, while he can be chased: on the field, within the draw's leash, and
 * the way to him short enough. Otherwise the grudge is dropped: only another shot renews it.
 */
function drawer(world: World, frame: Frame, people: readonly UnitState[], u: UnitState, m: EnemyMind): UnitState | undefined {
  const drawn = m.drawn;
  if (!drawn) return undefined;
  const p = people.find((x) => x.id === drawn.by);
  if (p && dist(u, p) <= drawn.leash && withinReach(world, frame, u, p)) return p;
  delete m.drawn;
  return undefined;
}

/**
 * The nearest of those who draw a raider on themselves and have it within their taunt, if any. One
 * the raider cannot get to, as behind a standing wall, does not draw it.
 */
function pickTaunter(world: World, frame: Frame, people: readonly UnitState[], u: UnitState): UnitState | undefined {
  const { units } = world.content;
  if (units[u.kind].behaviour !== 'raider') return undefined;
  let best: UnitState | undefined, bestD = Infinity;
  for (const p of people) {
    const taunt = units[p.kind].taunt;
    if (taunt === undefined) continue;
    const d = dist(u, p);
    if (d <= taunt && d < bestD && withinReach(world, frame, u, p)) { best = p; bestD = d; }
  }
  return best;
}

/** The building an enemy without a target should go for now, if any. */
function pickTarget(state: GameState, world: World, u: UnitState, m: EnemyMind, lane: LaneInfo): string | null {
  const { combat, units } = world.content;
  const open = (spotId: string): boolean => standing(state, spotId) && !m.givenUp.includes(spotId);
  const endNear = lane.track.length - m.progress <= combat.engageAhead;
  // On a land of the march there is the castle at the end of the road and nothing else.
  if (world.land.march) return endNear ? CASTLE_SPOT : null;
  const wallSpot = lane.def.wallSpotId;
  const wallAhead = lane.wallAt - m.progress;
  const wallNear = wallSpot !== undefined && open(wallSpot) && wallAhead >= 0 && wallAhead <= combat.engageAhead;

  if (units[u.kind].behaviour === 'hound') {
    if (wallNear) return wallSpot;
    // The nearest standing mill or mine within the hound's sense; the land's order breaks ties.
    let best: string | null = null, bestD = combat.houndSense + 1e-9;
    for (const spot of world.land.spots) {
      if (!world.content.buildings[spot.kind].economic || !open(spot.id)) continue;
      const d = dist(u, centreOf(footprintOf(world, spot.id)!));
      if (d < bestD) { best = spot.id; bestD = d; }
    }
    if (best) return best;
    return endNear ? CASTLE_SPOT : null;
  }

  // Raiders and rams take the buildings within reach of the lane one by one, in the order they
  // come along it: each when the enemy is level with it.
  let level: string | null = null, levelD = combat.levelWith + 1e-9;
  /** How far along the lane the next such building still to come stands. */
  let next = Infinity;
  for (const near of lane.near) {
    if (!open(near.spotId)) continue;
    const d = Math.abs(near.at - m.progress);
    if (d < levelD) { level = near.spotId; levelD = d; }
    else if (near.at > m.progress && near.at < next) next = near.at;
  }
  if (level) return level;
  // The wall and the castle wait until nothing within reach is left before them.
  if (wallNear && next > lane.wallAt) return wallSpot;
  if (endNear && next === Infinity) return CASTLE_SPOT;
  return null;
}

/** One step toward a building by the distance field; a standing wall in the way becomes the target instead. */
function towardSpot(world: World, frame: Frame, u: UnitState, m: EnemyMind, spotId: string): Wish {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const next = downhill(grid.w, grid.h, frame.cost, fieldToSpot(world, frame, spotId), cell);
  const rect = footprintOf(world, spotId)!;
  // Next to the building, or nowhere better to go: walk straight at it.
  if (next === -1 || frame.solid[next]) {
    const wall = next === -1 ? undefined : frame.wallAt.get(next);
    if (wall && wall !== spotId) {
      setTarget(m, wall, 'chase');
      return nearestInRect(u, footprintOf(world, wall)!);
    }
    return nearestInRect(u, rect);
  }
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

function towardPoint(world: World, frame: Frame, u: UnitState, m: EnemyMind, p: Vec): Wish {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const goal = cellIndex(grid, Math.floor(p.x), Math.floor(p.y));
  if (cell === goal) return p;
  const next = downhill(grid.w, grid.h, frame.cost, fieldToCell(world, frame, goal), cell);
  if (next === -1 || next === goal) return p;
  const wall = frame.wallAt.get(next);
  if (wall) {
    setTarget(m, wall, 'chase');
    return nearestInRect(u, footprintOf(world, wall)!);
  }
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

/**
 * The point a walking enemy heads for: a little ahead of where it has got to along its lane, on its
 * own side of the middle.
 */
function aimAlong(world: World, lane: LaneInfo, m: EnemyMind): Vec {
  const ahead = Math.min(m.progress + LOOK_AHEAD, lane.track.length);
  const mid = pointAt(lane.track, ahead), left = leftAt(lane.track, ahead);
  const at = { x: mid.x + left.x * m.offset, y: mid.y + left.y * m.offset };
  // A lane may be narrower ahead than a pack is wide: an enemy whose place across it lies in the rock
  // there goes through the middle. (Without this it walked into the rock and stood there for the rest
  // of the night: the remedies for the stuck put it back on the lane, and its place across the lane
  // took it into the rock again.)
  return isBlocked(world.grid, Math.floor(at.x), Math.floor(at.y)) ? mid : at;
}

/** On a land of the march an enemy comes back to its road no further along it than this from where it had got to, either way. */
const MARCH_WINDOW = 6;

/**
 * Where on its lane an enemy that has left it comes back to: the nearest point of the lane. On a land
 * of the march, the nearest point of the piece of the road around where it had got to: the road there
 * doubles back on itself, and the nearest point of the whole of it may lie on another stretch, a long
 * way on or a long way back. (Not simply where it had got to: a slow one in a crowd is carried on along
 * the road by those behind it, and sent back to its old place it would walk against them for good.)
 */
function backTo(world: World, lane: LaneInfo, u: UnitState, m: EnemyMind): { d: number; distance: number } {
  const t = lane.track;
  if (!world.land.march) return project(t, u);
  const from = Math.max(0, m.progress - MARCH_WINDOW), to = Math.min(t.length, m.progress + MARCH_WINDOW);
  let best = { d: m.progress, distance: Infinity };
  for (let i = 0; i + 1 < t.points.length; i += 1) {
    const len = t.at[i + 1] - t.at[i];
    if (len === 0 || t.at[i + 1] < from || t.at[i] > to) continue;
    const a = t.points[i], b = t.points[i + 1];
    const along = ((u.x - a.x) * (b.x - a.x) + (u.y - a.y) * (b.y - a.y)) / len;
    // The nearest point of this piece, held within the part of it that lies in the window.
    const k = Math.max(Math.max(0, from - t.at[i]), Math.min(Math.min(len, to - t.at[i]), along));
    const distance = Math.hypot(u.x - (a.x + ((b.x - a.x) * k) / len), u.y - (a.y + ((b.y - a.y) * k) / len));
    if (distance < best.distance) best = { d: t.at[i] + k, distance };
  }
  return best;
}

/** One that flies hovers this near the middle of what it bites. */
const HOVER = 0.5;
/** It is level with a farm, or at a wall, when it has got this near to it along its lane. */
const MET = 0.5;

/**
 * What one that flies does on a step. It flies along its lane, over everybody and everything. A
 * standing mill or mine within a hound's sense of the lane it bites when it comes level with it,
 * hovering over its middle; a standing wall of its lane too high for it stops it, and it bites the
 * wall; a lower wall it flies over, and at the lane's end it bites the castle. It looks at nobody of
 * the player's, never gets stuck, and leaves the field when it has bitten its fill or stayed its time.
 */
function raid(state: GameState, world: World, u: UnitState, m: EnemyMind, lane: LaneInfo): Wish {
  const { combat, units } = world.content;
  const def = units[u.kind];
  const r = m.raid!, limits = def.raid!;
  r.age += 1;
  if (r.bitten >= ticks(limits.biteSec) || r.age >= ticks(limits.maxSec)) {
    r.leaving = true;
    return null;
  }
  if (m.targetSpot !== null && !standing(state, m.targetSpot)) {
    // Down: on along the lane from where it left it.
    m.targetSpot = null;
    m.mode = 'lane';
  }
  if (m.targetSpot === null) {
    let best: string | null = null, bestD = Infinity;
    // On a land of the march nobody comes for the farms, and what flies does not either.
    for (const spot of world.land.march ? [] : world.land.spots) {
      if (!world.content.buildings[spot.kind].economic || !standing(state, spot.id)) continue;
      const c = centreOf(footprintOf(world, spot.id)!);
      const at = project(lane.track, c);
      if (at.distance > combat.houndSense || at.d > m.progress + MET) continue;
      const d = dist(u, c);
      if (d < bestD) { best = spot.id; bestD = d; }
    }
    const wallId = lane.def.wallSpotId;
    const wall = wallId === undefined ? undefined : buildingAt(state, wallId);
    const ahead = lane.wallAt - m.progress;
    if (best === null && wall && isStanding(wall) && wall.level > limits.overWalls && ahead >= 0 && ahead <= MET) best = wallId!;
    if (best === null && lane.track.length - m.progress <= combat.engageAhead) best = CASTLE_SPOT;
    if (best !== null) {
      m.targetSpot = best;
      m.mode = 'chase';
    }
  }
  if (m.targetSpot === null) return aimAlong(world, lane, m);
  const rect = footprintOf(world, m.targetSpot)!;
  if (distToRect(u, rect) <= def.attack.range) {
    u.attacking = true;
    r.bitten += 1;
  }
  const c = centreOf(rect);
  return dist(u, c) <= HOVER ? null : c;
}

/**
 * Decides what one enemy is after on this step and where it wants to move. An enemy that has its
 * target within reach stays where it is and is marked as attacking; `strike` deals the blow later
 * in the step. Units that are not enemies, the fallen and the thrown back are left alone.
 * `people` are the player's units alive on the field.
 */
export function decide(state: GameState, world: World, frame: Frame, people: readonly UnitState[], u: UnitState): Wish {
  const m = u.enemy;
  if (!m || u.hp <= 0) return null;
  u.attacking = false;
  // The holding (plan 32): who lets go and who pins is settled before anything else, the stunned and
  // the thrown back among them — one thrown out of its reach is free when it comes to.
  const holder = world.land.pinning ? pinOf(state, world, people, u, m) : null;
  if (isStunned(u)) return null;
  const lane = laneFor(world, m.lane, u.kind)!;
  const { combat, units } = world.content;
  const def = units[u.kind];
  if (def.behaviour === 'flyer') return raid(state, world, u, m, lane);
  // A pinned enemy has no wish to walk on: it strikes the first of those who hold it, and one pinned
  // from further than it reaches (`pinReach`) steps up to him — or it stood out its hold doing
  // nothing (the owner's game of 2026-10-08: marauders stood seven seconds a cell from a shieldbearer).
  if (holder) {
    u.attacking = dist(u, holder) - units[holder.kind].radius <= def.attack.range;
    return u.attacking ? null : { x: holder.x, y: holder.y };
  }

  // A person is let go when fallen or too far away; a building, when it is down.
  let person = m.targetUnit === null ? undefined : people.find((p) => p.id === m.targetUnit);
  // One drawn by a shot chases the shooter as far as the draw says, not as far as it would by itself.
  const leash = m.drawn !== undefined && m.drawn.by === m.targetUnit ? m.drawn.leash : combat.peopleLeash;
  if (m.targetUnit !== null && (!person || dist(u, person) > leash)) {
    setTarget(m, null, 'return');
    person = undefined;
    // The grudge goes with the chase: a hound turns again only when hurt again.
    m.provokedBy = null;
  }
  if (m.targetSpot !== null && !standing(state, m.targetSpot)) setTarget(m, null, 'return');
  // An enemy sent back to its lane for getting stuck chooses again only once it is there.
  const sentBack = m.mode === 'return' && m.stuckRetried;
  // On a land of the march nobody is gone for: neither the one who shot, nor the one who is near, nor the one who taunts.
  const march = world.land.march === true;
  // The king comes before buildings: an enemy at a wall turns on him when he comes near. A soldier
  // comes before a building only for an enemy that has not taken one yet.
  // A shot that drew the enemy turns it on the shooter, whatever it was after.
  if (m.drawn !== undefined && !sentBack && !march) {
    const by = drawer(world, frame, people, u, m);
    if (by && by.id !== m.targetUnit) {
      person = by;
      setTarget(m, null, 'chase', by.id);
    }
  }
  if (!person && !sentBack && !march) {
    person = pickPerson(world, frame, people, u, m);
    if (person) setTarget(m, null, 'chase', person.id);
  }
  // And those who draw the raiders on themselves come before other people.
  if (!sentBack && !march) {
    const taunter = pickTaunter(world, frame, people, u);
    // One held by a draw that is firm stays on the one who drew it.
    const held = m.drawn?.firm === true && person !== undefined && m.drawn.by === person.id;
    if (taunter && taunter !== person && !held && (!person || units[person.kind].taunt === undefined)) {
      person = taunter;
      setTarget(m, null, 'chase', taunter.id);
    }
  }
  if (!person && m.targetSpot === null && !sentBack) {
    const target = pickTarget(state, world, u, m, lane);
    if (target !== null) setTarget(m, target, 'chase');
  }

  // What the enemy is after now; if that changes below, the distance measured is to the old goal.
  const mode = m.mode, target = m.targetSpot, targetUnit = m.targetUnit;
  let wish: Wish;
  let goalDistance: number;
  if (person) {
    goalDistance = dist(u, person) - units[person.kind].radius;
    if (goalDistance <= def.attack.range) {
      u.attacking = true;
      wish = null;
    } else {
      wish = towardPoint(world, frame, u, m, person);
    }
  } else if (m.targetSpot !== null) {
    const rect = footprintOf(world, m.targetSpot)!;
    goalDistance = distToRect(u, rect);
    if (goalDistance <= def.attack.range) {
      u.attacking = true;
      wish = null;
    } else {
      wish = towardSpot(world, frame, u, m, m.targetSpot);
    }
  } else if (m.mode === 'return') {
    // Back to the nearest point of the lane, and on from there.
    const nearest = backTo(world, lane, u, m);
    goalDistance = nearest.distance;
    if (goalDistance <= BACK_ON_LANE) {
      m.progress = nearest.d;
      setTarget(m, null, 'lane');
      wish = null;
    } else {
      wish = towardPoint(world, frame, u, m, pointAt(lane.track, nearest.d));
    }
  } else {
    wish = aimAlong(world, lane, m);
    goalDistance = lane.track.length - m.progress;
  }

  // A sheep keeps what it was after and walks on, but does not strike; and one that stands at its
  // target without striking is not stuck: the watch waits until it is itself again.
  if (isSheep(u)) {
    u.attacking = false;
    return wish;
  }
  // A chase after a person is not watched: the one chased moves, and the leash ends the chase anyway.
  if (!person && m.mode === mode && m.targetSpot === target && m.targetUnit === targetUnit) {
    watchStuck(state, world, frame, u, m, lane, goalDistance);
  }
  return wish;
}

/** The blow of an enemy that stands at its target, once per attack interval. */
export function strike(state: GameState, world: World, u: UnitState, mods?: readonly ActiveMod[]): void {
  const m = u.enemy;
  if (!m || u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown -= 1;
  if (!u.attacking) return;
  const attack = world.content.units[u.kind].attack;
  if (m.targetUnit !== null) {
    const person = unitById(state, m.targetUnit);
    if (!person || person.hp <= 0) { u.attacking = false; return; }
    if (u.cooldown > 0) return;
    // A blow over an area takes everyone of that side around the one struck.
    const area = attack.area;
    const hit = area === undefined
      ? [person]
      // On a land of the holding the blow takes soldiers only: nobody strikes the king there, and one
      // who stood by his blades would fall to every chief they pinned.
      : state.units.filter((p) => p.side === person.side && p.hp > 0 && dist(p, person) <= area && (!world.land.pinning || p.soldier !== null));
    emit(state, { type: 'unitStruck', unitId: u.id, targetIds: hit.map((p) => p.id) });
    for (const p of hit) damageUnit(state, world, p.id, u.damage, attack.damageType, { unitId: u.id, via: 'attack' }, mods);
    u.cooldown = ticks(attack.intervalSec);
    return;
  }
  if (m.targetSpot === null) return;
  // Somebody else brought the target down earlier in this step.
  if (!standing(state, m.targetSpot)) { u.attacking = false; return; }
  if (u.cooldown > 0) return;
  emit(state, { type: 'unitAttacked', unitId: u.id, spotId: m.targetSpot });
  hitBuilding(state, world, m.targetSpot, u.damage, attack.damageType, { unitId: u.id, via: 'attack' }, mods);
  u.cooldown = ticks(attack.intervalSec);
}

/** Helps out an enemy that neither gets nearer to its goal nor attacks. */
function watchStuck(
  state: GameState, world: World, frame: Frame, u: UnitState, m: EnemyMind, lane: LaneInfo, goalDistance: number,
): void {
  const { combat, units } = world.content;
  // Close to a target that somebody is striking, or behind comrades who fight whomever: a crowd
  // waiting its turn. Those who strike hold their ground, and the rear ranks cannot get by.
  const waitingInCrowd =
    (m.targetSpot !== null &&
      goalDistance <= units[u.kind].attack.range + combat.crowdDepth &&
      state.units.some((other) => other.attacking && other.enemy?.targetSpot === m.targetSpot)) ||
    state.units.some((other) => other !== u && other.enemy !== null && other.attacking && dist(other, u) <= combat.crowdDepth);
  // But a crowd at a building beside the road does not wait for ever: the wall and the castle are
  // where everybody ends up, and a wait there is the fight itself; a house by the road with no place
  // left at it is left to those who have one. (The owner's game: a chief, a ram and six more stood
  // twenty-eight seconds by an order's house five others were striking, the wall two steps on.)
  const nearer = goalDistance < m.stuckBest - NEARER;
  const beside = m.targetSpot !== null && m.targetSpot !== CASTLE_SPOT && m.targetSpot !== lane.def.wallSpotId;
  if (combat.crowdWaitSec !== undefined && waitingInCrowd && beside && !u.attacking && !nearer) {
    m.crowdWait = (m.crowdWait ?? 0) + 1;
    if (m.crowdWait >= ticks(combat.crowdWaitSec)) {
      delete m.crowdWait;
      m.givenUp.push(m.targetSpot!);
      setTarget(m, null, 'return');
      return;
    }
  } else if (m.crowdWait !== undefined) delete m.crowdWait;
  if (u.attacking || waitingInCrowd || nearer) {
    // Striking, or getting on along the lane: whatever held the enemy up is behind it. The first
    // measurement after a change of goal says nothing yet.
    if (u.attacking || (m.mode === 'lane' && m.stuckBest !== NOT_MEASURED)) m.stuckRetried = false;
    if (goalDistance < m.stuckBest) m.stuckBest = goalDistance;
    m.stuckTicks = 0;
    return;
  }
  m.stuckTicks += 1;
  if (m.stuckTicks < ticks(combat.stuckSec)) return;
  if (m.mode === 'lane' && m.offset !== 0) {
    // Stuck while walking its lane, after nothing: what holds it stands in its place across the lane -
    // a tower beside the road, which a hound has no wish to bite. It gives the place up and goes by the
    // middle from here on. (The remedies below do not help it: it is on its lane already, and from the
    // lane its place across it takes it into the same thing again.)
    m.offset = 0;
    m.stuckTicks = 0;
    return;
  }
  if (!m.stuckRetried) {
    // First remedy: forget the target, walk back to the lane and choose again from there.
    m.stuckRetried = true;
    setTarget(m, null, 'return');
    return;
  }
  // Second remedy: give the target up for good and put the enemy on the nearest free point of its lane.
  const given = m.targetSpot;
  if (given !== null && given !== CASTLE_SPOT) m.givenUp.push(given);
  emit(state, { type: 'unitUnstuck', unitId: u.id, x: u.x, y: u.y, spotId: given });
  let d = backTo(world, lane, u, m).d;
  let back = pointAt(lane.track, d);
  while (d > 0 && frame.solid[cellIndex(world.grid, Math.floor(back.x), Math.floor(back.y))]) {
    d = Math.max(0, d - 0.5);
    back = pointAt(lane.track, d);
  }
  u.x = back.x;
  u.y = back.y;
  m.progress = d;
  m.stuckRetried = false;
  setTarget(m, null, 'lane');
}

/**
 * Moves a walking enemy's place along its lane forward, at the enemy's own speed, for as long as the
 * enemy keeps up with the point it heads for. The place is counted along the lane rather than
 * measured from where the enemy stands: on the inside of a bend the nearest point of the lane lies
 * behind, and an enemy that measured would never get round.
 */
export function noteProgress(world: World, u: UnitState): void {
  const m = u.enemy;
  if (!m || m.mode !== 'lane' || u.hp <= 0 || isStunned(u)) return;
  const lane = laneFor(world, m.lane, u.kind)!;
  if (dist(u, aimAlong(world, lane, m)) <= KEEPS_UP) {
    m.progress = Math.min(m.progress + speedOf(u) / TICKS_PER_SECOND, lane.track.length);
    return;
  }
  // Not keeping up may also be being ahead: a slow enemy is shoved down the lane by the fast ones
  // behind it — and on a land of the march, where the two sides do not hold each other, by a whole
  // crowd that nothing stops. Its place is then where it stands — on the lane, further along and not
  // far — or it would walk back to a point it has passed, against the crowd, and take no building it is
  // level with. One rule for every land; "on the lane" on a land of the march is the piece of the road
  // around where the enemy had got to (`backTo`), never another stretch across a strip of grass.
  const here = backTo(world, lane, u, m);
  if (here.distance <= KEEPS_UP && here.d > m.progress && here.d - m.progress <= (world.land.march ? MARCH_WINDOW : CARRIED)) m.progress = here.d;
}
