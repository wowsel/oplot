/**
 * The notes over the buildings, shown all at once while the key is held (or the button is on): what
 * stands where, its level, what the next one costs, how many of a squad are alive, what a mill brings.
 * What a note says, and where the notes go so that none lies on another. Plain functions: tested
 * without a browser.
 */
import { CASTLE_SPOT, buildingAt, incomeOf, squadReport, type GameState, type World } from '../../sim';
import { upgradeOffer } from '../cards/info';

export interface Pill {
  spotId: string;
  /** The key of the name in the game's strings: the variant's where there is one, the building's otherwise. */
  nameKey: string;
  level: number;
  maxLevel: number;
  /** A building in ruins says so and nothing more. */
  ruined: boolean;
  /** The squad of a house that keeps one: alive of all. */
  squad: { alive: number; size: number } | null;
  /** How many enemies the squad's blades hold on the road now (a land of the march); null when none. */
  holds: number | null;
  /** What it brings every morning; null for one that brings nothing. */
  income: number | null;
  /** The next level by day: its price and whether the gold in hand or the castle's level stands in the way; `'max'` at the top. Null by night, when nothing is bought. */
  next: { cost: number; short: boolean } | 'max' | null;
}

const MAX_LEVEL = 3;

/** How many enemies the men of this house hold now: those with a hand of one of its soldiers on them. */
export function heldBy(state: GameState, spotId: string): number {
  const mine = new Set<number>();
  for (const u of state.units) if (u.soldier?.squad === spotId && u.hp > 0) mine.add(u.id);
  if (mine.size === 0) return 0;
  let n = 0;
  for (const e of state.units) if (e.hp > 0 && e.enemy?.pinnedBy?.some((id) => mine.has(id)) === true) n += 1;
  return n;
}

/** The note of a spot; null for an empty one. */
export function pillOf(state: GameState, world: World, spotId: string): Pill | null {
  const b = buildingAt(state, spotId);
  if (!b) return null;
  const nameKey = b.variantId !== null ? `variant.${b.variantId}.name` : `building.${b.kind}`;
  const ruined = b.ruined === true || b.hp <= 0;
  const squad = !ruined ? squadReport(state, world, spotId) : null;
  const income = !ruined ? incomeOf(state, world, b) : 0;
  let next: Pill['next'] = null;
  if (state.phase === 'day' && !ruined) {
    const offer = upgradeOffer(state, world, b);
    next = 'target' in offer ? { cost: offer.cost, short: offer.blocked !== null } : 'max';
  }
  return {
    spotId, nameKey, level: b.level, maxLevel: MAX_LEVEL, ruined,
    squad: squad ? { alive: squad.alive, size: squad.size } : null,
    holds: squad ? heldBy(state, spotId) || null : null,
    income: income > 0 ? income : null,
    next,
  };
}

/** The notes of every building of the land, the castle first. */
export function pillsOf(state: GameState, world: World): Pill[] {
  const out: Pill[] = [];
  for (const id of [CASTLE_SPOT, ...world.land.spots.map((s) => s.id)]) {
    const p = pillOf(state, world, id);
    if (p) out.push(p);
  }
  return out;
}

export interface Box {
  id: string;
  /** Where the note wants to be: the middle of its lower edge, in points. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Placed {
  id: string;
  /** The left upper corner, in points. */
  left: number;
  top: number;
}

/**
 * Puts the notes where they want to be and moves apart those that would lie on one another: the
 * lower of two stays, the upper one goes up. All are kept inside the bounds. The order of the answer
 * is the order asked.
 */
export function spread(boxes: readonly Box[], bounds: { w: number; h: number }, gap = 3): Placed[] {
  const at = boxes.map((b) => ({
    id: b.id, w: b.w, h: b.h,
    left: Math.min(Math.max(b.x - b.w / 2, gap), Math.max(gap, bounds.w - b.w - gap)),
    top: Math.min(Math.max(b.y - b.h, gap), Math.max(gap, bounds.h - b.h - gap)),
  }));
  // From the lowest up: each takes its place, and one that meets a note already placed rises over it.
  const order = at.map((_, i) => i).sort((i, j) => at[j].top - at[i].top || at[i].left - at[j].left);
  const done: typeof at = [];
  const meets = (a: (typeof at)[number], b: (typeof at)[number]): boolean =>
    a.left < b.left + b.w + gap && b.left < a.left + a.w + gap && a.top < b.top + b.h + gap && b.top < a.top + a.h + gap;
  for (const i of order) {
    const me = at[i];
    for (let turn = 0; turn < done.length + 1; turn += 1) {
      const hit = done.find((d) => meets(me, d));
      if (!hit) break;
      me.top = hit.top - me.h - gap;
    }
    // Pushed off the top: it goes down under the lowest it met instead.
    if (me.top < gap) {
      me.top = gap;
      for (let turn = 0; turn < done.length + 1; turn += 1) {
        const hit = done.find((d) => meets(me, d));
        if (!hit) break;
        me.top = hit.top + hit.h + gap;
      }
    }
    done.push(me);
  }
  return at.map((a) => ({ id: a.id, left: a.left, top: a.top }));
}
