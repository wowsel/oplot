/**
 * What each soldier does on a step. A squad holds its post: soldiers with blades go for an enemy
 * that comes near, as long as it is not too far from the post, and come back when nobody is left;
 * soldiers who shoot keep to their places and shoot from them at whoever is within range.
 */
import type { ActiveMod } from './mods/active';
import { fitsPrefer, standsBehind, type HealDef, type UnitAttackDef, type UnitDef, type Vec } from './defs';
import { addEffect, canBeSheep, holdStruck, sheepify, stun } from './effects';
import { downhill } from './fields';
import { fieldToCellAlly, wallBetween, type Frame } from './frame';
import { dist } from './geometry';
import { cellIndex } from './grid';
import { launch } from './projectiles';
import { blowDamage } from './rules';
import { slotPoint } from './squads';
import { emit, type GameState, type UnitState } from './state';
import { TICKS_PER_SECOND, ticks } from './time';
import { airborne, castleDistance, damageUnit, gapTo, healUnit, nearestEnemies, unitById } from './units';
import type { World } from './world';
import type { Wish } from './enemies';

/** A soldier this close to its place stands still. */
const AT_PLACE = 1e-6;
/** Within this many cells of his place a soldier looks whether it is free, and takes another by it when it is not. */
const NEAR_PLACE = 1.5;
/** Two bodies nearer than the sum of their radii less this are in each other's way: a touch is not. */
const TOUCH = 0.02;
/** Where a place is looked for by one that is taken: round it, at one spacing of the squad and at two. */
const ROUND_PLACE: readonly Vec[] = [1, 2].flatMap((k) => Array.from({ length: 8 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 4) * k, y: Math.sin((i * Math.PI) / 4) * k })));

/** One step of the shortest way to a point for one of the player's units: through its own walls, round everything else. */
function toward(world: World, frame: Frame, u: UnitState, p: Vec): Vec {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const goal = cellIndex(grid, Math.floor(p.x), Math.floor(p.y));
  if (cell === goal) return p;
  const next = downhill(grid.w, grid.h, frame.costAlly, fieldToCellAlly(world, frame, goal), cell);
  if (next === -1 || next === goal) return p;
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

/** Whether the straight line from a unit to a point crosses nothing the player's units cannot stand in. */
function clearTo(world: World, frame: Frame, u: UnitState, p: Vec): boolean {
  const { grid } = world;
  const dx = p.x - u.x, dy = p.y - u.y;
  const n = Math.ceil(Math.hypot(dx, dy) / 0.2);
  for (let i = 1; i <= n; i += 1) {
    const cx = Math.floor(u.x + (dx * i) / n), cy = Math.floor(u.y + (dy * i) / n);
    if (cx < 0 || cy < 0 || cx >= grid.w || cy >= grid.h || frame.solidAlly[cy * grid.w + cx] !== 0) return false;
  }
  return true;
}

/**
 * Where a blade walks to get at its enemy: by the shortest way, from the middle of a cell to the middle
 * of the next. Past a building's corner that is a detour through the middle of the cell beside it — and
 * where a comrade who came first stands on that middle and strikes, the blade behind him wants the very
 * spot, is not let onto it, and stood a sixth of a cell short of its own enemy until others killed it
 * (the owner's first recorded game, night 3: the east knights by the mine). With the enemy in the cell
 * across a corner, one of the player's own striking from the next point of the way, and nothing between
 * the blade and its enemy, it walks straight at the enemy instead.
 */
function towardEnemy(state: GameState, world: World, frame: Frame, u: UnitState, target: UnitState): Vec {
  const next = toward(world, frame, u, target);
  if (next === target) return next;
  // Only where the enemy is in the cell across a corner: there the way through the cell beside is a
  // detour of a step. Further off the blade waits its turn behind those who strike, as a squad in a
  // pass does — and that waiting is what holds a pass (sent straight at the enemy from any distance,
  // the bots lost «Каменный перевал» 19 times in 100 instead of 3).
  if (Math.abs(Math.floor(target.x) - Math.floor(u.x)) !== 1 || Math.abs(Math.floor(target.y) - Math.floor(u.y)) !== 1) return next;
  const taken = state.units.some((s) =>
    s.side === 'ally' && s.id !== u.id && s.hp > 0 && s.attacking && dist(s, next) <= world.content.units[s.kind].radius);
  return taken && clearTo(world, frame, u, target) ? target : next;
}

/** Whether a weapon's `prefer` names an enemy of this kind. */
export function prefers(attack: UnitAttackDef, enemy: UnitDef): boolean {
  return fitsPrefer(attack.prefer, enemy);
}

/** An enemy counts as this many cells further for every blade of the player's that is already on it. */
const TAKEN = 1;

/**
 * The enemy that a soldier with a blade goes for: near enough to it, within the squad's leash, and
 * with a way to it that is not much longer than the straight line. Of such the one nearest to the
 * castle (`castleDistance`) — not the nearest to the blade: he does not look further than he did, he
 * chooses otherwise among those he sees — but one that
 * other blades are already on counts as further by a cell for each of them: four blades and three
 * enemies in a row are not four on one. An enemy the blade prefers counts as nearer by the land's
 * `preferNearer`. `sense` is how far from itself the soldier looks; `onlyPreferred` leaves the rest out.
 */
function nearestToCharge(
  state: GameState, world: World, frame: Frame, leashed: (e: UnitState) => boolean, u: UnitState, enemies: readonly UnitState[],
  sense: number = world.content.combat.soldierSense, onlyPreferred = false,
): UnitState | undefined {
  const { soldierPathMax, preferNearer } = world.content.combat;
  const { grid } = world;
  const attack = world.content.units[u.kind].attack;
  const here = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  let best: UnitState | undefined, bestScore = Infinity;
  for (const e of enemies) {
    const d = dist(u, e);
    if (d > sense || !leashed(e)) continue;
    const liked = attack.prefer !== undefined && prefers(attack, world.content.units[e.kind]);
    if (onlyPreferred && !liked) continue;
    let on = 0;
    for (const other of state.units) if (other.id !== u.id && other.hp > 0 && other.soldier?.targetUnit === e.id) on += 1;
    const score = castleDistance(world, e) + on * TAKEN - (liked ? preferNearer ?? 0 : 0);
    if (score >= bestScore) continue;
    if (fieldToCellAlly(world, frame, cellIndex(grid, Math.floor(e.x), Math.floor(e.y)))[here] > soldierPathMax) continue;
    best = e;
    bestScore = score;
  }
  return best;
}

/** A shooter leaves the enemy it shoots at for one this many cells nearer to the castle, and for no less. */
const KEEPS = 1;

/** A blade keeps this close to a shooter of its own that stands between it and its enemy, and no closer, before it presses on. */
const SCREEN = 1;

/** Whether one of the player's shooters stands in a blade's way to its enemy: beside the blade and nearer to the enemy than it. */
function screened(state: GameState, world: World, u: UnitState, target: UnitState): boolean {
  const mine = dist(u, target);
  if (gapTo(world, u, target) <= 0.05) return false;
  return state.units.some((s) =>
    s.soldier !== null && s.hp > 0 && s.id !== u.id && standsBehind(world.content.units[s.kind].attack)
    && dist(u, s) < SCREEN && dist(s, target) < mine);
}

/** A blade steps round one of its own who stands this near ahead of it, beyond their two radii, and strikes. */
const AHEAD = 0.15;
/** It goes round the whole line of those who strike within this many cells of it, not round the one man. */
const LINE = 1.5;

/**
 * Where a blade walks when one of the player's own who is striking stands right ahead of it on its
 * way: such a one holds his ground, and the blade would push into his back for ever. It goes round
 * the line of them by the side fewer of them stand on, by the left when they stand evenly.
 */
function round(state: GameState, world: World, frame: Frame, u: UnitState, to: Vec): Vec {
  const dx = to.x - u.x, dy = to.y - u.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-9) return to;
  const fx = dx / d, fy = dy / d;
  const r = world.content.units[u.kind].radius;
  let blocked = false, lean = 0;
  /** The line of those who strike, as it is gone round. */
  const line: UnitState[] = [];
  for (const s of state.units) {
    if (s.side !== 'ally' || s.id === u.id || s.hp <= 0 || !s.attacking) continue;
    // A shooter makes way by himself.
    if (s.soldier !== null && standsBehind(world.content.units[s.kind].attack)) continue;
    const sx = s.x - u.x, sy = s.y - u.y;
    const gap = Math.hypot(sx, sy);
    if (gap > LINE) continue;
    // On which side of the way he stands, and how far to that side.
    lean += fx * sy - fy * sx;
    // Ahead: touching, short of the goal and within a right angle of the way.
    line.push(s);
    if (gap <= r + world.content.units[s.kind].radius + AHEAD && gap < d && sx * fx + sy * fy >= gap * 0.7) blocked = true;
  }
  if (!blocked) return to;
  let side = lean > 1e-9 ? -1 : 1;
  // Not by a side where there is no room for a man between the end of the line and a building or a
  // rock, when the other side has it: under the corner of a mine a shieldbearer walked into such a
  // pocket for ten seconds, with the road open behind his comrades' backs (the owner's game of
  // 2026-10-06, night 6).
  // The room is looked for at the end of the line on each side: the line is gone round whole.
  const end = (k: number): UnitState => line.reduce((best, s) => ((s.x - best.x) * -fy * k + (s.y - best.y) * fx * k > 0 ? s : best));
  if (!roomBeside(world, frame, u, end(side), fx, fy, side) && roomBeside(world, frame, u, end(-side), fx, fy, -side)) side = -side;
  return { x: u.x + (fx - fy * side), y: u.y + (fy + fx * side) };
}

/** The steps of the way round a comrade that are looked at: a twelfth of a circle each, a third of a circle in all. */
const ARC_STEP = Math.PI / 12, ARC_STEPS = 8;

/**
 * Whether a blade can step round a comrade by a side: the arc it would walk — at their two radii from
 * him, from where the blade is towards that side of its way — lies on ground the player's units can
 * stand on. Bodies are not looked at: only what does not move.
 */
function roomBeside(world: World, frame: Frame, u: UnitState, s: UnitState, fx: number, fy: number, side: number): boolean {
  const { grid } = world;
  const reach = world.content.units[u.kind].radius + world.content.units[s.kind].radius;
  const from = Math.atan2(u.y - s.y, u.x - s.x);
  // The side of the way, as `round` steps to it; the arc turns from the blade towards it.
  const px = -fy * side, py = fx * side;
  const turn = Math.cos(from) * py - Math.sin(from) * px >= 0 ? 1 : -1;
  for (let i = 0; i <= ARC_STEPS; i += 1) {
    const a = from + turn * i * ARC_STEP;
    const cx = Math.floor(s.x + Math.cos(a) * reach), cy = Math.floor(s.y + Math.sin(a) * reach);
    if (cx < 0 || cy < 0 || cx >= grid.w || cy >= grid.h || frame.solidAlly[cy * grid.w + cx] !== 0) return false;
  }
  return true;
}

/**
 * Whether a blade of this squad may go for this enemy: the leash. One within `soldierLeash` of the
 * post; or one right beside the man (`followGuard`) when the squad follows the king or the enemy is
 * after one of the player's people.
 *
 * On a land of the holding a squad told to hold holds (`holdLeash`, the owner's game of 2026-10-08: a squad posted under a
 * tower walked out of the tower's reach after its enemies): its man takes only an enemy he can strike
 * without stepping further than that from the post, so he never stands further from it. One still on
 * his way to the post answers an enemy beside him as before.
 */
export function inLeash(world: World, squad: { post: Vec; mode: string }, u: UnitState, e: UnitState): boolean {
  const { combat, units } = world.content;
  const beside = dist(u, e) <= combat.followGuard && (squad.mode === 'follow' || (e.enemy !== null && e.enemy.targetUnit !== null));
  const hold = squad.mode === 'hold' && world.land.pinning ? combat.holdLeash : undefined;
  if (hold === undefined) return dist(squad.post, e) <= combat.soldierLeash || beside;
  if (dist(squad.post, e) - units[e.kind].radius <= hold + units[u.kind].attack.range) return true;
  return beside && dist(squad.post, u) > hold + HOLD_SLACK;
}

/** A man this much further from the post than `holdLeash` is on his way there, not at it. */
const HOLD_SLACK = 0.5;

/**
 * Where a blade of a squad that holds may step on his way to an enemy: no further from the post than
 * `holdLeash` — he trails nobody out of it. One on his way to the post is not kept.
 */
function kept(world: World, squad: { post: Vec; mode: string }, u: UnitState, wish: Wish): Wish {
  const hold = squad.mode === 'hold' && world.land.pinning ? world.content.combat.holdLeash : undefined;
  if (wish === null || hold === undefined || dist(squad.post, u) > hold + HOLD_SLACK) return wish;
  const out = dist(squad.post, wish);
  if (out <= hold) return wish;
  const at = { x: squad.post.x + ((wish.x - squad.post.x) * hold) / out, y: squad.post.y + ((wish.y - squad.post.y) * hold) / out };
  return dist(u, at) <= AT_PLACE ? null : at;
}

/**
 * Decides what one soldier is after on this step and where it wants to move. A soldier that has its
 * target within reach is marked as attacking; `soldierStrikes` deals the blow later in the step.
 * `enemies` are the enemies alive on the field: none by day.
 */
export function soldierWish(state: GameState, world: World, frame: Frame, all: readonly UnitState[], u: UnitState): Wish {
  const m = u.soldier;
  if (!m || u.hp <= 0) return null;
  u.attacking = false;
  const { combat, units } = world.content;
  const attack = units[u.kind].attack;
  const { post, mode } = state.squads[m.squad];

  const shoots = attack.projectileSpeed !== undefined;
  // What flies is out of a blade's reach and of a leap's: only one who shoots sees it at all.
  const air = all.some((e) => airborne(world, e));
  const enemies = air && !shoots ? all.filter((e) => !airborne(world, e)) : all;
  if (attack.leap !== undefined) {
    // One that leaps never leaves its place: it picks, within the weapon's range of the squad's post
    // and of where it stands, the enemy with the most health — the nearest of equals — and `soldierStrikes` does the rest.
    // But two of a squad do not leap at one enemy while there is another in reach, and a poison is not
    // spent on one who has it: first come the enemies nobody of the squad is on and who will not be
    // poisoned still when this one can leap, then the poisoned, and last those a comrade is on. Two on
    // a chief who is alone is right.
    const taken = new Set<number>();
    for (const o of state.units) {
      if (o.id !== u.id && o.hp > 0 && o.soldier !== null && o.soldier.squad === m.squad && o.soldier.targetUnit !== null) taken.add(o.soldier.targetUnit);
    }
    const rank = (e: UnitState): number =>
      taken.has(e.id) ? 2 : attack.leap?.poison !== undefined && e.effects.some((x) => x.kind === 'poison' && x.ticksLeft > u.cooldown) ? 1 : 0;
    let best: UnitState | undefined, bestRank = Infinity;
    for (const e of enemies) {
      // Within the weapon's range of the post — that is what the squad guards — and of the man himself:
      // one sent to a far post walks there first, and does not leap across the land from where the
      // order found him (the owner's game of 2026-10-06: 20.9 cells).
      if (dist(post, e) > attack.range || dist(u, e) > attack.range) continue;
      const r = rank(e);
      if (!best || r < bestRank || (r === bestRank && (e.maxHp > best.maxHp || (e.maxHp === best.maxHp && dist(post, e) < dist(post, best))))) { best = e; bestRank = r; }
    }
    m.targetUnit = best?.id ?? null;
    u.attacking = best !== undefined;
    const home = wayHome(state, world, frame, u, post, best !== undefined);
    return home === null ? null : round(state, world, frame, u, toward(world, frame, u, home));
  }
  if (attack.heal !== undefined) {
    // One who mends goes for nobody: he keeps to his place, as a shooter does, and `soldierStrikes`
    // finds the one to mend. He is never marked as attacking.
    m.targetUnit = null;
    const home = wayHome(state, world, frame, u, post, false);
    return home === null ? null : toward(world, frame, u, home);
  }
  let target = m.targetUnit === null ? undefined : enemies.find((e) => e.id === m.targetUnit);
  if (shoots) {
    // A shooter never leaves its place for an enemy, and lets go of one that has left its range.
    if (target && gapTo(world, u, target) > attack.range) target = undefined;
    // Of those within its range it shoots at the one nearest to the castle: what flies before everybody
    // — nobody else will bring it down — then those his weapon prefers, then the rest. Within a class he
    // leaves the one he has only for one that is nearer to the castle by more than `KEEPS`: two that
    // walk side by side do not take him from one to the other and back.
    {
      const liked = attack.prefer === undefined ? undefined : (e: UnitState): boolean => fitsPrefer(attack.prefer, units[e.kind]);
      const cls = (e: UnitState): number => (airborne(world, e) ? 2 : liked?.(e) ? 1 : 0);
      const top = nearestEnemies(state, world, u, { range: attack.range, air: 'first', by: 'castle', ...(liked ? { prefer: liked } : {}) }).at(0);
      // One that aims at the most health does so among those on the ground: what flies comes before them.
      const best = top && attack.aim === 'most-health' && !airborne(world, top) ? healthiest(state, world, u, attack.range) : top;
      if (!target || (best && (cls(best) > cls(target) || (cls(best) === cls(target) && attack.aim !== 'most-health' && castleDistance(world, best) < castleDistance(world, target) - KEEPS)))) target = best;
    }
  } else {
    // A blade goes for an enemy that comes near, and lets go of one that has got too far from the post.
    // A squad that follows the king has its post where he is, and he walks faster than it does: its
    // soldiers also take on whoever is right beside them, or they would be cut down on the way.
    // And wherever the squad's post is, a soldier answers an enemy right beside it that is after one of
    // the player's people: one on his way to a far post is not cut down without a blow.
    const leashed = (e: UnitState): boolean => inLeash(world, state.squads[m.squad], u, e);
    if (target && !leashed(target)) target = undefined;
    // A blade with a dash ready looks as far as it can dash.
    const charge = attack.charge;
    const ready = charge !== undefined && (m.chargeWait ?? 0) <= 0;
    const sense = ready ? Math.max(combat.soldierSense, charge.range) : combat.soldierSense;
    // One busy with an enemy it does not prefer lets it go for one it does.
    if (target && attack.prefer !== undefined && !prefers(attack, units[target.kind])) {
      target = nearestToCharge(state, world, frame, leashed, u, enemies, sense, true) ?? target;
    }
    target ??= nearestToCharge(state, world, frame, leashed, u, enemies, sense);
    // Plan 32, the holding: a blade that pins somebody fights one he pins, the first of them, and does
    // not walk off after one who passes by — or the hand he walked away with let its enemy go.
    // One he pins who is out of his leash (thrown back, or pinned from afar) is not gone after: it steps up to him.
    if (world.land.pinning && target?.enemy?.pinnedBy?.includes(u.id) !== true) {
      target = enemies.find((e) => e.enemy?.pinnedBy?.includes(u.id) === true && leashed(e)) ?? target;
    }
    const dashing = u.effects.some((e) => e.kind === 'charge');
    if (charge !== undefined) {
      if (dashing && (!target || target.id !== m.targetUnit)) {
        // The one it dashed at is gone, or another is taken: the dash is over.
        u.effects = u.effects.filter((e) => e.kind !== 'charge');
      } else if (!dashing && ready && target && gapTo(world, u, target) > attack.range) {
        // Not in reach yet: the dash. Time enough to cover its range, and a little over.
        u.effects.push({ kind: 'charge', ticksLeft: Math.ceil((charge.range / charge.speed) * TICKS_PER_SECOND) + ticks(0.5), speed: charge.speed });
        m.chargeWait = ticks(charge.cooldownSec);
      }
    }
  }
  m.targetUnit = target?.id ?? null;
  if (target) {
    if (m.rest !== undefined) delete m.rest;
    // A blade does not reach through a standing wall: the soldier walks into the gateway.
    u.attacking = gapTo(world, u, target) <= attack.range && (shoots || !wallBetween(world, frame, u, target));
    // A blade stands at its enemy or walks up to it; a shooter shoots on its way to its place. A blade
    // that strikes from behind one of its own shooters does not stand there: it presses on to the
    // enemy, and the shooter makes way for it.
    if (!shoots) {
      if (u.attacking && !screened(state, world, u, target)) return null;
      return kept(world, state.squads[m.squad], u, round(state, world, frame, u, towardEnemy(state, world, frame, u, target)));
    }
  }
  const place = wayHome(state, world, frame, u, post, target !== undefined);
  if (place === null) return null;
  return shoots ? toward(world, frame, u, place) : round(state, world, frame, u, toward(world, frame, u, place));
}

/**
 * Where a soldier with nobody to go for walks to, or null when he stands. One who has an enemy
 * (`engaged`: a shooter shoots on his way) goes to his place by the post as he always did. One who
 * has none comes to rest: at his place when it is free; when somebody stands in it — a soldier at
 * rest, the king standing, a ram — at the nearest free place by it. Once at rest he does not walk for
 * less than a body's width while whatever shoved him stands where he stood, steps back once when it
 * has gone, and only one shoved further looks for a place again. Two at rest who are in each other's
 * way are parted once by `separate`, and rest where that left them. (Before: a soldier walked at his place on every step, was pushed
 * off it by whoever stood there, and walked back — half the squads of a crowded gate twitched all day.)
 */
function wayHome(state: GameState, world: World, frame: Frame, u: UnitState, post: Vec, engaged: boolean): Vec | null {
  const m = u.soldier!;
  const place = slotPoint(world, post, m.slot);
  if (engaged) {
    if (m.rest !== undefined) delete m.rest;
    return dist(u, place) <= AT_PLACE ? null : place;
  }
  const { units } = world.content;
  const radius = units[u.kind].radius;
  const reaches = (o: UnitState, p: Vec): boolean => dist(o, p) < radius + units[o.kind].radius - TOUCH;
  const near = (o: UnitState): boolean => o.id !== u.id && o.hp > 0 && Math.abs(o.x - place.x) <= NEAR_PLACE + 3 && Math.abs(o.y - place.y) <= NEAR_PLACE + 3;
  if (m.rest !== undefined) {
    const at = m.rest;
    const off = at.px === place.x && at.py === place.y ? dist(u, at) : Infinity;
    if (off <= AT_PLACE) return null;
    if (off <= 2 * radius) {
      // Shoved a little. While one of the player's people or a ram is still in his place he stays
      // where he is; when it is free he steps back, once.
      const held = state.units.some((o) => near(o) && reaches(o, at) && (o.side === 'ally' || units[o.kind].behaviour === 'ram'));
      return held ? null : { x: at.x, y: at.y };
    }
    // Shoved far, or the place by the post is another: he looks again.
    delete m.rest;
  }
  const rest = (at: Vec): null => { m.rest = { x: at.x, y: at.y, px: place.x, py: place.y }; return null; };
  const d = dist(u, place);
  if (d <= AT_PLACE) return rest(place);
  if (d > NEAR_PLACE) return place;
  // What a place is taken by: those who stand — a soldier at rest, the king standing, a ram — and a
  // soldier with nobody to fight whose own place lies in this one: of two who come for one place the
  // nearer has it, and the other looks beside (pushing for it, the two stood breast to breast for good).
  const standing: UnitState[] = [], coming: UnitState[] = [];
  /** Those of the coming whose own place lies in his: they are after the same ground. */
  const rivals = new Set<number>();
  const kingStill = state.king.moveX === 0 && state.king.moveY === 0 && state.king.dash === null;
  for (const o of state.units) {
    if (!near(o)) continue;
    if (o.soldier === null) {
      if (o.side === 'ally' ? kingStill : units[o.kind].behaviour === 'ram') standing.push(o);
    } else if (o.soldier.rest !== undefined) standing.push(o);
    else if (Object.hasOwn(state.squads, o.soldier.squad)) {
      const his = slotPoint(world, state.squads[o.soldier.squad].post, o.soldier.slot);
      // One who shoots from his place stands there as well as one at rest.
      if (o.attacking || o.soldier.targetUnit !== null) { if (dist(o, his) <= AT_PLACE) standing.push(o); continue; }
      if (dist(o, his) > NEAR_PLACE) continue;
      coming.push(o);
      if (dist(his, place) < radius + units[o.kind].radius - TOUCH) rivals.add(o.id);
    }
  }
  const before = (o: UnitState): boolean => { const mine = dist(u, place), his = dist(o, place); return his < mine || (his === mine && o.id < u.id); };
  const taken = (p: Vec): boolean => standing.some((o) => reaches(o, p)) || coming.some((o) => reaches(o, p) && (p !== place || (rivals.has(o.id) && before(o))));
  if (!taken(place)) return place;
  // The nearest free place by it; of two as near, the one nearer to him.
  const { grid } = world;
  const { squadSpacing } = world.content.combat;
  let best: Vec | undefined, bestD = Infinity, bestOwn = Infinity;
  const offer = (p: Vec): void => {
    const cx = Math.floor(p.x), cy = Math.floor(p.y);
    if (cx < 0 || cy < 0 || cx >= grid.w || cy >= grid.h || frame.solidAlly[cy * grid.w + cx] !== 0 || taken(p)) return;
    const dp = dist(p, place), own = dist(p, u);
    if (dp < bestD - 1e-9 || (dp < bestD + 1e-9 && own < bestOwn)) { best = p; bestD = dp; bestOwn = own; }
  };
  // Where he is, if it is by his place and nobody is in his way there.
  offer({ x: u.x, y: u.y });
  for (const at of ROUND_PLACE) offer({ x: place.x + at.x * squadSpacing, y: place.y + at.y * squadSpacing });
  // No room anywhere by it: he waits where he is.
  if (best === undefined) return null;
  return dist(u, best) <= AT_PLACE ? rest(best) : best;
}

/**
 * Whom one who mends gives health to: the living one of the player's people within his range who has
 * lost the largest share of his health — the king as any other. Those who mend themselves come after
 * everybody else, he himself among them; of equals, the one who stands earlier in the list of units.
 * Undefined when everybody near is whole.
 */
function mostHurt(state: GameState, world: World, u: UnitState, heal: HealDef): UnitState | undefined {
  const { range } = heal;
  const rest = heal.restSec === undefined ? undefined : ticks(heal.restSec);
  const apart = heal.perTargetSec === undefined ? undefined : ticks(heal.perTargetSec);
  let best: UnitState | undefined, bestShare = Infinity, bestMender = true;
  for (const p of state.units) {
    if (p.side !== 'ally' || p.hp <= 0 || p.hp >= p.maxHp || dist(u, p) > range) continue;
    // The mending's own limits: one still under blows, one somebody has mended on this step, one mended a moment ago.
    if (rest !== undefined && p.struckTick !== undefined && state.tick - p.struckTick < rest) continue;
    if (heal.single === true && p.mendedTick === state.tick) continue;
    if (apart !== undefined && p.mendedTick !== undefined && state.tick - p.mendedTick < apart) continue;
    const mender = world.content.units[p.kind].attack.heal !== undefined;
    const share = p.hp / p.maxHp;
    if (best && (mender !== bestMender ? mender : share >= bestShare)) continue;
    best = p; bestShare = share; bestMender = mender;
  }
  return best;
}

/** The living enemy within a unit's range that has the most health; of equals, the nearest to the castle. */
function healthiest(state: GameState, world: World, u: UnitState, range: number): UnitState | undefined {
  let best: UnitState | undefined;
  // Nearest to the castle first: a later one takes the place only with more health.
  for (const e of nearestEnemies(state, world, u, { range, count: Infinity, by: 'castle' })) if (!best || e.hp > best.hp) best = e;
  return best;
}

/**
 * A chain: from the enemy nearest to the unit to the nearest one not yet hit within the chain's leap
 * of the last, and on. Who is hit is settled first and the damage dealt after, in that order. The
 * weapon's sheep, when it is due, falls on the first one hit — and is kept back, as a shot's is,
 * while that one would not be turned or a shot that would turn it is on its way.
 */
function castChain(state: GameState, world: World, u: UnitState, attack: UnitAttackDef, chain: NonNullable<UnitAttackDef['chain']>, mods?: readonly ActiveMod[]): void {
  const m = u.soldier!;
  // A chain goes through the air and over the ground alike.
  const first = nearestEnemies(state, world, u, { range: attack.range, air: 'any' }).at(0);
  if (!first) return;
  const hit: UnitState[] = [first];
  while (hit.length < chain.targets) {
    const last = hit[hit.length - 1];
    const next = nearestEnemies(state, world, last, { range: chain.jump, count: hit.length + 1, air: 'any' }).find((e) => !hit.includes(e));
    if (!next) break;
    hit.push(next);
  }
  const due = attack.sheep !== undefined && (m.shots ?? 0) >= attack.sheep.every - 1
    && canBeSheep(world, first) && !state.projectiles.some((p) => p.sheep !== undefined && p.targetId === first.id);
  emit(state, { type: 'unitChained', unitId: u.id, hitIds: hit.map((e) => e.id) });
  // The chain's damage grows with the squad's level as the weapon's does, and goes through whatever changes a blow.
  const caster = { ...u, damage: (u.damage * chain.damage) / attack.damage };
  const source = { unitId: u.id, via: 'attack' as const };
  for (const e of hit) damageUnit(state, world, e.id, blowDamage(state, world, caster, attack, e, mods), attack.damageType, source, mods);
  if (due && first.hp > 0) sheepify(state, world, first, ticks(attack.sheep!.sec), attack.sheep!.speedMul);
  if (attack.sheep !== undefined) m.shots = due ? 0 : Math.min((m.shots ?? 0) + 1, attack.sheep.every - 1);
}

/** The blow, the shot or the mending of a soldier, once per attack interval. */
export function soldierStrikes(state: GameState, world: World, u: UnitState, mods?: readonly ActiveMod[]): void {
  const m = u.soldier;
  if (!m || u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown -= 1;
  if (m.chargeWait !== undefined && m.chargeWait > 0) m.chargeWait -= 1;
  // A frenzy cools: a stage for every `decaySec` without a blow.
  if (m.frenzy !== undefined && m.frenzy > 0) {
    m.frenzyIdle = (m.frenzyIdle ?? 0) + 1;
    if (m.frenzyIdle >= ticks(world.content.units[u.kind].attack.frenzy?.decaySec ?? 1)) { m.frenzy -= 1; m.frenzyIdle = 0; }
  }
  const heal = world.content.units[u.kind].attack.heal;
  if (heal !== undefined) {
    // Before any damage is worked out: what makes blows harder does not make the mending stronger.
    if (u.cooldown > 0) return;
    const hurt = mostHurt(state, world, u, heal);
    // Nobody to mend: he stays ready.
    if (!hurt) return;
    healUnit(state, hurt.id, u.damage, { unitId: u.id, via: 'attack' });
    if (heal.single === true || heal.perTargetSec !== undefined) hurt.mendedTick = state.tick;
    u.cooldown = ticks(world.content.units[u.kind].attack.intervalSec);
    return;
  }
  if (!u.attacking || m.targetUnit === null) return;
  const target = unitById(state, m.targetUnit);
  // Somebody else brought the target down earlier in this step.
  if (!target || target.hp <= 0) { u.attacking = false; return; }
  if (u.cooldown > 0) return;
  const attack = world.content.units[u.kind].attack;
  const damage = blowDamage(state, world, u, attack, target, mods);
  const source = { unitId: u.id, via: 'attack' as const };
  if (attack.leap !== undefined) {
    // There and back on one step: the view draws the leap from the event.
    emit(state, { type: 'unitLeapt', unitId: u.id, targetId: target.id, x: target.x, y: target.y });
    const landed = damageUnit(state, world, target.id, damage, attack.damageType, source, mods) > 0;
    const poison = attack.leap.poison;
    if (landed && poison && target.hp > 0) {
      addEffect(target, { kind: 'poison', ticksLeft: ticks(poison.sec), dps: poison.dps, damageType: poison.damageType, source: { unitId: u.id, via: 'effect' } });
    }
  } else if (attack.projectileSpeed !== undefined) {
    // A weapon with a chain counts the enemies within its range as it strikes: enough of them, and
    // it is the chain; fewer, the shot.
    if (attack.chain !== undefined && nearestEnemies(state, world, u, { range: attack.range, count: attack.chain.atLeast, air: 'any' }).length >= attack.chain.atLeast) {
      castChain(state, world, u, attack, attack.chain, mods);
      u.cooldown = ticks(attack.intervalSec);
      return;
    }
    // The shot that is due to turn its target is kept back while that one would not be turned, or
    // while such a shot is already on its way to it: two of a squad do not spend theirs on one enemy.
    const due = attack.sheep !== undefined && (m.shots ?? 0) >= attack.sheep.every - 1
      && canBeSheep(world, target) && !state.projectiles.some((p) => p.sheep !== undefined && p.targetId === target.id);
    const shot = launch(state, world, {
      source, from: u, speed: attack.projectileSpeed, damage, damageType: attack.damageType,
      ...(attack.splash !== undefined ? { splash: attack.splash } : {}),
      ...(due ? { sheep: { ticks: ticks(attack.sheep!.sec), mul: attack.sheep!.speedMul } } : {}),
      ...(attack.look !== undefined ? { look: attack.look } : {}),
    }, target);
    // The air is full: the soldier stays ready.
    if (!shot) return;
    if (attack.sheep !== undefined) m.shots = due ? 0 : Math.min((m.shots ?? 0) + 1, attack.sheep.every - 1);
    emit(state, { type: 'unitShot', unitId: u.id, projectileId: shot.id, targetId: target.id, ...(attack.look !== undefined ? { look: attack.look } : {}) });
  } else {
    emit(state, { type: 'unitStruck', unitId: u.id, targetIds: [target.id] });
    const landed = damageUnit(state, world, target.id, damage, attack.damageType, source, mods) > 0;
    if (landed) holdStruck(state, world, u, attack, target, mods);
    // A blade that draws turns the one it hurt, if that one is of the kind it draws, on the striker.
    const behaviour = world.content.units[target.kind].behaviour;
    if (attack.draws !== undefined && landed && target.hp > 0 && target.enemy && behaviour !== undefined && attack.draws.behaviours.includes(behaviour)) {
      target.enemy.drawn = { by: u.id, leash: attack.draws.leash, ...(attack.draws.overTaunt ? { firm: true as const } : {}) };
    }
    // Every blow, landed or not, puts a frenzy one stage up.
    if (attack.frenzy !== undefined) { m.frenzy = Math.min(attack.frenzy.max, (m.frenzy ?? 0) + 1); m.frenzyIdle = 0; }
    // The blow that ends a dash stuns the one it lands on.
    if (attack.charge !== undefined && u.effects.some((e) => e.kind === 'charge')) {
      u.effects = u.effects.filter((e) => e.kind !== 'charge');
      if (landed && target.hp > 0) stun(target, ticks(attack.charge.stunSec));
    }
  }
  u.cooldown = ticks(attack.intervalSec * (1 - ((attack.frenzy?.stepPct ?? 0) / 100) * (m.frenzy ?? 0)));
}
