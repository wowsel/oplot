/**
 * The holding (plan 32), on a land that has `pinning`. An enemy that can strike, from where it
 * stands, a blade of a squad that holds a post is pinned by him: it has no wish to walk, strikes him,
 * and keeps its place along the road. A blade has as many hands as his kind says (`UnitDef.pins`), an
 * enemy costs as many as its kind says (`UnitDef.pinCost`, one unless said); the hands of the blades
 * within its reach are summed, and when fewer live hands than its cost are left all of them let go.
 *
 * The enemy does not go after the blade along the land: it is pinned where it could strike already,
 * or from as far as its kind says (`pinReach`) — then it steps up to him — and is let go when the gap
 * is more than the greater of the two and a little. A hand that has let go rests (`pinRestSec`)
 * before it pins again, whoever stands in the blade's place by then; a hold lasts no longer than
 * `pinMaxSec`, after which the enemy cannot be pinned for `pinFreeSec`.
 *
 * Nothing of this is kept by a soldier: the hands in use are counted from the enemies each step.
 */
import { dist } from './geometry';
import { NOT_MEASURED, type EnemyMind, type GameState, type UnitState } from './state';
import { ticks } from './time';
import type { World } from './world';

/** A pinned enemy is let go when the gap to the blade is more than its reach and this much. */
export const PIN_SLACK = 0.6;

/** The hand rests from now: `pinRestSec` of the land's content, if it has any. */
function rest(state: GameState, world: World, holders: readonly number[]): void {
  const sec = world.content.combat.pinRestSec;
  if (sec === undefined || sec <= 0 || holders.length === 0) return;
  const till = state.tick + ticks(sec);
  const all = (state.pinRest ??= {});
  for (const id of holders) (all[id] ??= []).push(till);
}

/** The hands of this blade that rest now. The rests that are over are forgotten here. */
function resting(state: GameState, id: number): number {
  const list = state.pinRest?.[id];
  if (list === undefined) return 0;
  const left = list.filter((till) => till > state.tick);
  if (left.length === list.length) return left.length;
  if (left.length > 0) state.pinRest![id] = left;
  else {
    delete state.pinRest![id];
    if (Object.keys(state.pinRest!).length === 0) delete state.pinRest;
  }
  return left.length;
}

/** The enemy walks its road again, from where it had got to along it: no way back to the lane, nobody's rescue. */
function free(state: GameState, world: World, m: EnemyMind, lost: readonly number[]): void {
  rest(state, world, lost);
  delete m.pinnedBy;
  delete m.pinnedAt;
  delete m.pinIdle;
  m.targetUnit = null;
  m.targetSpot = null;
  m.mode = 'lane';
  m.stuckBest = NOT_MEASURED;
  m.stuckTicks = 0;
}

/**
 * One step of the rule for one enemy, before anything else it decides: lets it go if it is to be let
 * go, pins it if it is to be pinned. Returns the blade it strikes — the first of those who hold it —
 * or null when it is free.
 */
export function pinOf(state: GameState, world: World, people: readonly UnitState[], u: UnitState, m: EnemyMind): UnitState | null {
  const { combat, units } = world.content;
  const def = units[u.kind];
  if (def.behaviour === 'flyer') return null;
  const reach = def.attack.range;
  const gap = (p: UnitState): number => dist(u, p) - units[p.kind].radius;
  /** A blade with hands, of a squad that holds a post within its leash of the enemy. */
  const holds = (p: UnitState): boolean => {
    if (p.soldier === null || p.hp <= 0 || (units[p.kind].pins ?? 0) <= 0) return false;
    // Some are held only by the kinds named for them: a hound runs past everybody but a spearman.
    if (def.pinOnlyBy !== undefined && !def.pinOnlyBy.includes(p.kind)) return false;
    const squad = Object.hasOwn(state.squads, p.soldier.squad) ? state.squads[p.soldier.squad] : undefined;
    return squad !== undefined && squad.mode === 'hold' && dist(squad.post, u) <= combat.soldierLeash;
  };
  const cost = def.pinCost ?? 1;

  if (m.pinnedBy !== undefined) {
    const kept: number[] = [], lost: number[] = [];
    for (const id of m.pinnedBy) {
      const p = people.find((x) => x.id === id);
      (p !== undefined && holds(p) && gap(p) <= Math.max(reach, def.pinReach ?? 0) + PIN_SLACK ? kept : lost).push(id);
    }
    const max = combat.pinMaxSec;
    const broke = max !== undefined && state.tick - (m.pinnedAt ?? state.tick) >= ticks(max);
    // One that cannot get to the blade that holds it — others stand around him already — does not
    // stand behind them for the whole hold: it breaks free as one whose hold has run out.
    let crowded = false;
    if (kept.length >= cost && combat.pinIdleSec !== undefined) {
      const first = people.find((x) => x.id === kept[0])!;
      if (gap(first) <= reach) delete m.pinIdle;
      else {
        m.pinIdle = (m.pinIdle ?? 0) + 1;
        crowded = m.pinIdle >= ticks(combat.pinIdleSec);
      }
    }
    if (broke || crowded || kept.length < cost) {
      free(state, world, m, m.pinnedBy);
      // One that broke free of a hold is nobody's for a while: or the next hand would have it on the spot.
      if ((broke || crowded) && (combat.pinFreeSec ?? 0) > 0) m.pinFreeUntil = state.tick + ticks(combat.pinFreeSec!);
      return null;
    }
    if (lost.length > 0) { rest(state, world, lost); m.pinnedBy = kept; }
    m.targetUnit = kept[0];
    return people.find((x) => x.id === kept[0])!;
  }

  if (m.pinFreeUntil !== undefined) {
    if (state.tick < m.pinFreeUntil) return null;
    delete m.pinFreeUntil;
  }
  // The blades it could strike from where it stands — or has run into, for one that is pinned only so — the nearest first.
  const within = def.pinReach ?? reach;
  const near = people.filter((p) => holds(p) && gap(p) <= within).sort((a, b) => gap(a) - gap(b) || b.id - a.id);
  if (near.length === 0) return null;
  const used = new Map<number, number>();
  for (const e of state.units) for (const id of e.enemy?.pinnedBy ?? []) used.set(id, (used.get(id) ?? 0) + 1);
  const hands: number[] = [];
  for (const p of near) {
    const idle = units[p.kind].pins! - (used.get(p.id) ?? 0) - resting(state, p.id);
    for (let i = 0; i < idle && hands.length < cost; i += 1) hands.push(p.id);
    if (hands.length >= cost) break;
  }
  // Hands enough, or it walks on.
  if (hands.length < cost) return null;
  m.pinnedBy = hands;
  m.pinnedAt = state.tick;
  m.targetUnit = hands[0];
  m.targetSpot = null;
  m.mode = 'chase';
  m.stuckBest = NOT_MEASURED;
  m.stuckTicks = 0;
  return near[0];
}

/** The hands of the enemies that fell on this step rest: called before the fallen are taken off the field. */
export function restOfFallen(state: GameState, world: World): void {
  if (!world.land.pinning) return;
  for (const u of state.units) if (u.hp <= 0 && u.enemy?.pinnedBy !== undefined) rest(state, world, u.enemy.pinnedBy);
}
