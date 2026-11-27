import { standsBehind, type Side, type Vec } from './defs';
import type { Frame } from './frame';
import { slotPoint } from './squads';
import { KING_ID, type GameState, type UnitState } from './state';
import { TICKS_PER_SECOND } from './time';
import { airborne, isRushing, speedOf } from './units';
import type { World } from './world';
import type { Wish } from './enemies';

/** How far from his place by the post a soldier still counts as standing at it, in cells. */
const AT_HIS_PLACE = 0.5;

/** Whether a unit of this side may stand at the point. */
function free(world: World, frame: Frame, side: Side, x: number, y: number): boolean {
  const cx = Math.floor(x), cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= world.grid.w || cy >= world.grid.h) return false;
  return (side === 'ally' ? frame.solidAlly : frame.solid)[cy * world.grid.w + cx] === 0;
}

/** Whether a straight move to another cell is open; a move across a corner needs both cells beside it open. */
function open(world: World, frame: Frame, side: Side, x0: number, y0: number, x1: number, y1: number): boolean {
  if (!free(world, frame, side, x1, y1)) return false;
  if (Math.floor(x0) === Math.floor(x1) || Math.floor(y0) === Math.floor(y1)) return true;
  return free(world, frame, side, x1, y0) && free(world, frame, side, x0, y1);
}

/** Moves a unit by (dx, dy) as far as the ground allows: the whole way, or along one axis, or not at all. */
export function nudge(world: World, frame: Frame, u: UnitState, dx: number, dy: number): void {
  if (u.enemy !== null && airborne(world, u)) {
    // What flies goes over rock, water, walls and houses: only the edge of the field holds it.
    u.x = Math.min(Math.max(u.x + dx, 0), world.grid.w - 1e-6);
    u.y = Math.min(Math.max(u.y + dy, 0), world.grid.h - 1e-6);
    return;
  }
  if (open(world, frame, u.side, u.x, u.y, u.x + dx, u.y + dy)) { u.x += dx; u.y += dy; }
  else if (dx !== 0 && free(world, frame, u.side, u.x + dx, u.y)) u.x += dx;
  else if (dy !== 0 && free(world, frame, u.side, u.x, u.y + dy)) u.y += dy;
}

/**
 * Moves each of the player's units that stands where it cannot — a building has just gone up under
 * it — to the middle of the nearest free cell.
 */
export function freeAllies(state: GameState, world: World, frame: Frame): void {
  for (const u of state.units) {
    if (u.side !== 'ally' || free(world, frame, 'ally', u.x, u.y)) continue;
    const at = nearestFreeCell(world, frame, u);
    if (at) { u.x = at.x; u.y = at.y; }
  }
}

/** The middle of the cell nearest to a point where the player's units can stand, if there is any. */
export function nearestFreeCell(world: World, frame: Frame, p: Vec): Vec | null {
  const { w } = world.grid;
  let best = -1, bestD = Infinity;
  for (let i = 0; i < frame.solidAlly.length; i += 1) {
    if (frame.solidAlly[i]) continue;
    const dx = (i % w) + 0.5 - p.x, dy = Math.floor(i / w) + 0.5 - p.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { best = i; bestD = d; }
  }
  return best < 0 ? null : { x: (best % w) + 0.5, y: Math.floor(best / w) + 0.5 };
}

/** Walks every unit toward where it wants to be, at its own speed. */
export function walk(world: World, frame: Frame, units: readonly UnitState[], wishes: readonly Wish[]): void {
  units.forEach((u, i) => {
    const wish = wishes[i];
    if (!wish) return;
    const dx = wish.x - u.x, dy = wish.y - u.y;
    const d = Math.hypot(dx, dy);
    if (d === 0) return;
    const step = Math.min(speedOf(u) / TICKS_PER_SECOND, d);
    nudge(world, frame, u, (dx / d) * step, (dy / d) * step);
  });
}

/**
 * Pushes overlapping units apart as circles, each by half of the overlap. One who strikes holds his
 * ground against one who walks: the walker gives way the whole overlap, so that a line of fighters
 * is not shoved about by those who come up behind it. Nobody is pushed into a wall or a rock. A unit
 * in a rush neither pushes nor is pushed: it goes through. The player's own units push each other
 * less firmly, and his shooters give way to his blades whoever of them strikes; a blade that is
 * walking (`wishes`, unit by unit) passes through a shooter of its own, and a shooter that is walking
 * passes through a blade of its own that neither walks nor strikes. A ram gives way to none of the
 * player's people: they give way to it. On a land of the march the two sides do not push each other
 * at all.
 */
export function separate(state: GameState, world: World, frame: Frame, wishes: readonly Wish[] = []): void {
  const units = state.units;
  const radius = units.map((u) => world.content.units[u.kind].radius);
  const { allyPush } = world.content.combat;
  const flies = units.map((u) => u.enemy !== null && airborne(world, u));
  const march = world.land.march === true;
  const pinning = world.land.pinning === true;
  // The player's soldiers who shoot: they make way for his blades.
  const shooter = units.map((u) => u.side === 'ally' && u.soldier !== null && standsBehind(world.content.units[u.kind].attack));
  const blade = units.map((u) => u.side === 'ally' && u.soldier !== null && !standsBehind(world.content.units[u.kind].attack));
  const ram = units.map((u) => u.side === 'enemy' && world.content.units[u.kind].behaviour === 'ram');
  /** At his place by his squad's post, or within a step of it, with nobody to fight. */
  const settled = (u: UnitState): boolean => {
    const m = u.soldier!;
    if (u.attacking || m.targetUnit !== null) return false;
    const squad = Object.hasOwn(state.squads, m.squad) ? state.squads[m.squad] : undefined;
    if (!squad) return false;
    // One who has come to rest by a place that was taken is at his place too.
    if (m.rest !== undefined) return true;
    const place = slotPoint(world, squad.post, m.slot);
    return Math.hypot(u.x - place.x, u.y - place.y) <= AT_HIS_PLACE;
  };
  /** The king neither walks nor dashes. */
  const kingStill = state.king.moveX === 0 && state.king.moveY === 0 && state.king.dash === null;
  /** With nobody to fight. */
  const unengaged = (u: UnitState): boolean => !u.attacking && u.soldier!.targetUnit === null;
  for (let i = 0; i < units.length; i += 1) {
    if (isRushing(units[i])) continue;
    for (let j = i + 1; j < units.length; j += 1) {
      const a = units[i], b = units[j];
      if (isRushing(b)) continue;
      // What flies and what walks do not meet.
      if (flies[i] !== flies[j]) continue;
      // On a land of the march the enemy walks through the player's units: one who strikes holds his
      // ground, and a soldier striking in the road would be a plug nobody can take out.
      if (march && a.side !== b.side) continue;
      // Plan 32, the holding: a pinned enemy and a free one do not push each other — the pinned strike,
      // and everybody gave way to them the whole overlap: twelve of them were a wall across the road.
      // Two pinned keep apart as ever.
      if (pinning && a.enemy !== null && b.enemy !== null && (a.enemy.pinnedBy !== undefined) !== (b.enemy.pinnedBy !== undefined)) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const reach = radius[i] + radius[j];
      if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) continue;
      const d = Math.hypot(dx, dy);
      if (d >= reach) continue;
      // Two units on the very same spot are pushed apart sideways, the older one to the left.
      const nx = d === 0 ? 1 : dx / d, ny = d === 0 ? 0 : dy / d;
      // The player's own units give way to each other: one walks through the others, and they close up
      // again. And it is the soldiers who give way to the king, never he to them.
      const own = a.side === 'ally' && b.side === 'ally';
      const overlap = (reach - d) * (own ? allyPush : 1);
      // The share of the overlap each gives way: all of it to one who strikes, from one who does not.
      // Between a blade and a shooter of the player's it is always the shooter who steps aside, shooting
      // or not: a squad of bowmen on a road is not a wall to the spearmen behind it. And a blade on its
      // way walks through him without a push, or it would carry him along to the enemy.
      const pair = shooter[i] && blade[j] ? j : blade[i] && shooter[j] ? i : -1;
      if (pair >= 0 && wishes[pair]) continue;
      // And a shooter on its way walks through a blade that stands idle: four spearmen at their post in
      // a pass one cell wide were a cage to the bowmen sent through them - one stood in the middle of the
      // four for good, another before them. A blade that strikes holds its ground as before.
      const walker = pair === j ? i : pair === i ? j : -1;
      if (walker >= 0 && wishes[walker] && !units[pair].attacking) continue;
      // The same between soldiers of two squads, blades or shooters alike: one on his way walks through
      // one of another squad who is at his place by his post and has no enemy. (At his place, not merely
      // still: those the walker has shoved a little keep stepping back to their places, and three who
      // all step are a knot that never comes undone.)
      // Of his own squad too: a squad sent across the land comes to its post from the far side, and the
      // one whose place is behind his comrades' stood before the two of them, a tenth of a cell between.
      if (own && a.soldier !== null && b.soldier !== null) {
        const settledA = settled(a), settledB = settled(b);
        if ((settledB && !settledA && wishes[i]) || (settledA && !settledB && wishes[j])) continue;
        // One on his way, with nobody to fight, walks through one who stands at rest, wherever his own
        // place is: he does not shove a comrade off a place that one holds.
        if ((b.soldier.rest !== undefined && !wishes[j] && wishes[i] && unengaged(a)) || (a.soldier.rest !== undefined && !wishes[i] && wishes[j] && unengaged(b))) continue;
        // And two of different squads on their way, with nobody to fight, walk through each other: two
        // squads that met head on in a pass one cell wide stood there pushing.
        if (a.soldier.squad !== b.soldier.squad && !settledA && !settledB && wishes[i] && wishes[j] && unengaged(a) && unengaged(b)) continue;
      }
      // And a king who stands still is no gate to his own soldiers: one on his way, with nobody to fight,
      // walks through him. Not one who is at his place already: a soldier whose place the king stands on
      // is pushed off it as before, and does not end where the king is.
      if (own && kingStill && (a.id === KING_ID || b.id === KING_ID)) {
        const k = a.id === KING_ID ? j : i;
        if (units[k].soldier !== null && wishes[k] && unengaged(units[k]) && !settled(units[k])) continue;
      }
      // A ram is a siege engine: men do not hold it with their bodies. The player's people give way to
      // it the whole overlap, striking or not, and go on striking it while it is in their reach (the
      // owner's game of 2026-10-06, night 7: three shieldbearers on the road, and the ram stood
      // before them until it was killed).
      const engine = ram[i] && b.side === 'ally' ? i : ram[j] && a.side === 'ally' ? j : -1;
      const shareA = engine === i ? 0 : engine === j ? 1 : pair === j ? 1 : pair === i ? 0
        : a.attacking === b.attacking ? 0.5 : a.attacking ? 0 : 1;
      if (!(own && a.id === KING_ID)) nudge(world, frame, a, -nx * overlap * shareA, -ny * overlap * shareA);
      if (!(own && b.id === KING_ID)) nudge(world, frame, b, nx * overlap * (1 - shareA), ny * overlap * (1 - shareA));
      // Two who stand at rest and were in each other's way rest where the push left them: they are
      // parted once, and neither walks back into the other.
      if (own && a.soldier?.rest !== undefined && b.soldier?.rest !== undefined && !wishes[i] && !wishes[j]) {
        a.soldier.rest.x = a.x; a.soldier.rest.y = a.y;
        b.soldier.rest.x = b.x; b.soldier.rest.y = b.y;
      }
    }
  }
}
