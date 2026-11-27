/**
 * The mop-up. A night's last few enemies may get to work on a building where nobody sees them: every
 * squad holds its post, the king is down or far away, and one marauder chews through a wall, a
 * barracks and the castle for minutes (found in a battle with the king down: 561 seconds). When
 * nobody more is to come this night, few are left, and one of them has struck a building for some
 * seconds with nobody after it, the nearest squad that holds a post and has nobody to fight goes for
 * it, and comes back to its post when that enemy is gone.
 *
 * The squad's post is moved to the enemy for the time — for those who shoot, to a shot's length from
 * it: everything a soldier does by his post he then does there. The player's order comes first: a squad told anything forgets the sortie (`orders.ts`),
 * and a squad that follows the king is never sent. Not on a land of the march: nothing is struck there
 * but the castle, and the squads stand in the road already.
 */
import { standsBehind, type UnitAttackDef, type Vec } from './defs';
import { variantOf } from './buildings';
import { dist } from './geometry';
import { isOpen } from './squads';
import type { GameState, SquadState, UnitState } from './state';
import { KING_ID } from './state';
import { ticks } from './time';
import { airborne } from './units';
import type { World } from './world';

/** The rule holds when no more than this many enemies are alive, nobody more is to come... */
export const MOPUP_ENEMIES = 4;
/** ...and one of them has been at a building for longer than this, in seconds, with nobody after it. */
export const MOPUP_AFTER_SEC = 6;
/** A king this near to the enemy is taken to be dealing with it. */
const KING_NEAR = 3;

/** Whether a squad of this barracks may be sent after this enemy at all. */
function fit(state: GameState, world: World, spotId: string, enemy: UnitState): boolean {
  const attack = weaponOf(state, world, spotId);
  if (attack === undefined) return false;
  // Those who mend fight nobody.
  if (attack.heal !== undefined) return false;
  // A squad of blades is never sent after one that flies: it would stand under it and look up.
  if (airborne(world, enemy) && !standsBehind(attack)) return false;
  return true;
}

/** The weapon of the soldiers of a barracks, if it has a squad. */
function weaponOf(state: GameState, world: World, spotId: string): UnitAttackDef | undefined {
  const b = state.buildings[spotId];
  const unit = b ? variantOf(world, b)?.squad?.unit : undefined;
  return unit === undefined ? undefined : world.content.units[unit].attack;
}

/** Those who shoot hold this much nearer than their shot carries. */
const SHOT_MARGIN = 1;
/** ...and, when the place for that is built over, no nearer to the enemy than this. */
const SHOT_NEAREST = 1.5;

/**
 * Where a squad sent after an enemy holds. The blades (`back` 0): where the enemy stands. Those who
 * shoot: `back` cells from it on the side of the post they left — they went under the enemy's blows
 * otherwise, and a squad of bowmen sent to stand on a chief was a squad lost. Where that point is
 * built over or is rock, the nearest free one is looked for: nearer to the enemy along the same line,
 * down to a cell and a half, then round the enemy at the full distance, a little to either side at a
 * time, never behind it. Where there is none at all, the squad keeps the post it has.
 */
export function sortiePost(world: World, enemy: Vec, home: Vec, back: number, otherwise: Vec): Vec {
  const d = dist(home, enemy);
  const reach = Math.min(back, d);
  if (reach <= 1e-9) return isOpen(world, enemy.x, enemy.y) ? { x: enemy.x, y: enemy.y } : otherwise;
  const ux = (home.x - enemy.x) / d, uy = (home.y - enemy.y) / d;
  const at = (r: number, turn: number): Vec => {
    const c = Math.cos(turn), s = Math.sin(turn);
    return { x: enemy.x + (ux * c - uy * s) * r, y: enemy.y + (ux * s + uy * c) * r };
  };
  for (let r = reach; r >= Math.min(reach, SHOT_NEAREST) - 1e-9; r -= 0.5) {
    const p = at(r, 0);
    if (isOpen(world, p.x, p.y)) return p;
  }
  for (let step = 1; step <= 4; step += 1) {
    for (const side of [1, -1]) {
      const p = at(reach, side * step * (Math.PI / 9));
      if (isOpen(world, p.x, p.y)) return p;
    }
  }
  return otherwise;
}

function by(state: GameState, world: World, spotId: string, e: UnitState, home: Vec, otherwise: Vec): Vec {
  const weapon = weaponOf(state, world, spotId);
  const back = weapon && standsBehind(weapon) ? Math.max(0, weapon.range - SHOT_MARGIN) : 0;
  return sortiePost(world, e, home, back, otherwise);
}

function recall(squad: SquadState): void {
  if (!squad.sortie) return;
  squad.post = squad.sortie.home;
  delete squad.sortie;
}

/** Calls back every squad that is out on a sortie: the night is over. */
export function recallAll(state: GameState): void {
  for (const squad of Object.values(state.squads)) {
    recall(squad);
    delete squad.stay;
  }
}

/** One step of the rule. `enemies` are the enemies alive on the field. */
export function mopUp(state: GameState, world: World, enemies: readonly UnitState[]): void {
  if (world.land.march) return;
  // In the order of the land's spots, as everything about squads is done.
  const squads = world.land.spots.filter((s) => Object.hasOwn(state.squads, s.id)).map((s) => ({ id: s.id, squad: state.squads[s.id] }));
  for (const { id, squad } of squads) {
    if (!squad.sortie) continue;
    const quarry = enemies.find((e) => e.id === squad.sortie!.unit);
    // The enemy is gone, or the squad was told to follow the king meanwhile, or the squad has fallen
    // to the last man (a squad of nobody is after nobody, and another may go): back to the post.
    const fallen = !state.units.some((u) => u.soldier?.squad === id && u.hp > 0);
    if (!quarry || squad.mode !== 'hold' || fallen) recall(squad);
    else squad.post = by(state, world, id, quarry, squad.sortie.home, squad.post);
  }
  if (state.spawns.length > 0 || enemies.length === 0 || enemies.length > MOPUP_ENEMIES) return;
  const king = state.units.find((u) => u.id === KING_ID);
  for (const e of enemies) {
    const m = e.enemy!;
    // At a building — or at one who mends: those who mend fight nobody, and one marauder at a cleric the
    // other cleric mended was a night of ten minutes. Anybody else struck strikes back, and that is an answer.
    const struck = m.targetUnit === null ? undefined : state.units.find((u) => u.id === m.targetUnit);
    const mender = struck !== undefined && struck.soldier !== null && world.content.units[struck.kind].attack.heal !== undefined;
    const working = e.attacking && (m.targetSpot !== null || mender);
    const answered = (king !== undefined && king.hp > 0 && dist(king, e) <= KING_NEAR)
      || state.units.some((u) => u.soldier !== null && u.hp > 0 && u.soldier.targetUnit === e.id)
      || squads.some(({ squad }) => squad.sortie?.unit === e.id);
    if (!working || answered) {
      if (m.unanswered !== undefined) delete m.unanswered;
      continue;
    }
    m.unanswered = (m.unanswered ?? 0) + 1;
    if (m.unanswered <= ticks(MOPUP_AFTER_SEC)) continue;
    // The nearest squad that holds a post, is not out already and has nobody to fight.
    let best: SquadState | undefined, bestId = '', bestD = Infinity;
    for (const { id, squad } of squads) {
      if (squad.mode !== 'hold' || squad.sortie || squad.stay || !fit(state, world, id, e)) continue;
      const soldiers = state.units.filter((u) => u.soldier?.squad === id && u.hp > 0);
      if (soldiers.length === 0 || soldiers.some((u) => u.soldier!.targetUnit !== null)) continue;
      const d = dist(squad.post, e);
      if (d < bestD) { best = squad; bestId = id; bestD = d; }
    }
    if (!best) continue;
    best.sortie = { unit: e.id, home: { x: best.post.x, y: best.post.y } };
    best.post = by(state, world, bestId, e, best.sortie.home, best.post);
    delete m.unanswered;
  }
}
