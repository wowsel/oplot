/**
 * The hand that leads the king for a bot: where he waits for the night, and what he is told on a
 * step of the night. A hand is not perfect: it looks at the field a few times a second, and it never
 * puts the king on exactly the same spot. Both come from the battle's seed, so that a game is the
 * same when played again and two hundred games are two hundred different evenings.
 */
import {
  airborne, buildingAt, centreOf, cellIndex, defaultPost, dist, footprintOf, downhill, fieldToCellAlly, frameOf, gapTo, kingAbility, kingOf, kingWeapon, nextRandom, pointAt, slotPoint, wallBetween,
  type BuildingState, type Command, type GameState, type UnitState, type Vec, type World,
} from '../sim';
import { busyGates, gateOf, tonight } from './strategies';
import type { KingStyle } from './strategy';

/** How far from the place he guards the king goes for an enemy, in cells. */
const GUARD = 4;
/** How far inside a pass, from its wall towards the castle, the king waits. */
const BEHIND_WALL = 1.5;
/** The king falls back to the castle below this share of his health. */
const FALL_BACK = 0.3;
/** The rush is used on an enemy no further than this. */
const RUSH_AT = 3;
/** Below this share of his health even the reckless hand stops walking into blows. */
const CAREFUL = 0.35;
/** Those who mend stand this far behind the post of the blades they mend: a raider notices people at three cells. */
const BEHIND_BLADES = 2.5;
/** A ram this near the wall of its lane, in cells along the lane, has reached it. */
const AT_WALL = 2;

/** What a hand may be told to do as it did before plan 20a: for the tests that compare the two. */
export interface HandOptions {
  /** The king does not know a ram from any other enemy, by night or when he takes his place. */
  blindToRams?: boolean;
  /** How often the infantry goes out is drawn from the hand's own generator, after its other draws, and not from a stream of its own. */
  sharedStream?: boolean;
}

export interface Hand {
  style: KingStyle;
  /** The hand's own generator; the simulation's is not touched. */
  rng: number;
  /** Steps between two looks at the field. */
  every: number;
  /** Where the king waits tonight. */
  station: Vec;
  /** The gate whose wave he meets; null when he waits by the castle. */
  gateId: string | null;
  /** He has been badly hurt this night and stays by the castle. */
  fellBack: boolean;
  /** The reckless hand's own measure: below this share of his health he stops walking into blows. */
  careful: number;
  /** How likely an infantry squad of his is to go out to the farm of its side for a night; the rest of the time it stays behind its wall. */
  outward: number;
  /**
   * The generator the squads' posts are drawn from: the same for a seed whatever the hand's style,
   * so that two hands on one seed are the same player in everything but the king.
   */
  posts: { rng: number };
  /** Rams are the king's first target: one that strikes or has reached the wall is gone for before anyone else. */
  seesRams: boolean;
}

export function newHand(style: KingStyle, seed: number, family = false, options: HandOptions = {}): Hand {
  const hand: Hand = {
    style, rng: seed ^ 0x5bd1e995, every: 0, station: { x: 0, y: 0 }, gateId: null, fellBack: false, careful: CAREFUL, outward: 1,
    posts: { rng: seed ^ 0x27d4eb2f }, seesRams: options.blindToRams !== true,
  };
  // Three to eight looks a second.
  hand.every = 4 + Math.floor(nextRandom(hand) * 7);
  // The reckless hand is a player's: it looks at the field ten to fifteen times a second.
  // No two players are alike: one looks at the field fifteen times a second and one seven, one backs
  // off at half his health and one at a fifth.
  if (style === 'reckless') {
    hand.every = 2 + Math.floor(nextRandom(hand) * 3);
    hand.careful = CAREFUL + (nextRandom(hand) - 0.5) * 0.3;
  }
  // One of a family guards his farms always, another never, most now and then.
  // From a stream of its own: a seed's player guards his farms as often whichever hand leads his king.
  if (options.sharedStream) hand.posts = hand;
  if (family) hand.outward = nextRandom(hand.posts);
  return hand;
}

const isRam = (world: World, kind: string): boolean => world.content.units[kind]?.behaviour === 'ram';

/** The rams that strike already or have reached the wall of their lane: what the king goes for before anyone else. */
export function pressingRams(state: GameState, world: World): UnitState[] {
  return state.units.filter((e) => {
    if (e.side !== 'enemy' || e.hp <= 0 || !e.enemy || !isRam(world, e.kind)) return false;
    const lane = world.lanes.get(e.enemy.lane);
    return e.enemy.targetSpot !== null || (lane !== undefined && e.enemy.progress >= lane.wallAt - AT_WALL);
  });
}

function standable(state: GameState, world: World, p: Vec): boolean {
  const { w, h } = world.grid;
  const cx = Math.floor(p.x), cy = Math.floor(p.y);
  return cx >= 0 && cy >= 0 && cx < w && cy < h && frameOf(state, world).solidAlly[cy * w + cx] === 0;
}

/** Chooses where the king waits for the coming night. Called by day, after the buying. */
export function takeStation(state: GameState, world: World, hand: Hand): void {
  hand.fellBack = false;
  const busy = busyGates(state, world);
  // The careless player takes a side for the night as it comes to him: any of those the enemy comes by.
  const taken = hand.style === 'castle' ? undefined : hand.style === 'reckless' && busy.length > 0 ? busy[Math.floor(nextRandom(hand) * busy.length)] : busy[0];
  // On a night of rams he waits where the most of them come: a ram is what breaks the wall and the castle.
  const waves = tonight(state, world);
  const rams = (id: string): number => Object.entries(waves.get(id)?.kinds ?? {}).reduce((n, [kind, count]) => n + (isRam(world, kind) ? count : 0), 0);
  const sieged = hand.seesRams && taken !== undefined ? [...busy].sort((a, b) => rams(b) - rams(a))[0] : undefined;
  const gateId = sieged !== undefined && rams(sieged) > 0 ? sieged : taken;
  let at = world.land.kingStart;
  hand.gateId = null;
  if (gateId !== undefined) {
    const lane = world.lanes.get(gateId)!;
    at = pointAt(lane.track, Math.min(lane.wallAt + BEHIND_WALL, lane.track.length));
    hand.gateId = gateId;
  }
  // Never the same spot twice: up to half a cell off.
  const off = { x: at.x + nextRandom(hand) - 0.5, y: at.y + nextRandom(hand) - 0.5 };
  hand.station = standable(state, world, off) ? off : at;
}

/** The direction of the next step of the shortest way to a point, round whatever the king cannot pass. */
export function towards(state: GameState, world: World, u: UnitState, p: Vec): Vec {
  const { grid } = world;
  const frame = frameOf(state, world);
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const goal = cellIndex(grid, Math.floor(p.x), Math.floor(p.y));
  let to = p;
  if (cell !== goal) {
    const next = downhill(grid.w, grid.h, frame.costAlly, fieldToCellAlly(world, frame, goal), cell);
    if (next !== -1 && next !== goal) to = { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
  }
  const d = dist(u, to);
  return d < 1e-6 ? { x: 0, y: 0 } : { x: (to.x - u.x) / d, y: (to.y - u.y) / d };
}

/** How far before the end of the road the squads of a land of the march stand: the blades, and the shooters behind them. */
const MARCH_BLADES = 6, MARCH_SHOOTERS = 2.5;

/**
 * On a land of the march nobody comes for a farm and nobody strikes a soldier: every squad stands in
 * the road itself, on its last stretch, which every gate's road ends with — the blades further out,
 * the shooters behind them by the castle. Squads that follow the king are left with him.
 */
function marchPosts(state: GameState, world: World): Command[] {
  const out: Command[] = [];
  const road = world.lanes.get(world.land.lanes[0].gateId)!.track;
  for (const b of Object.values(state.buildings)) {
    if (b.kind !== 'infantry' && b.kind !== 'archers') continue;
    if (world.content.buildings[b.kind].variants.find((v) => v.id === b.variantId)?.squad?.mode === 'follow') continue;
    const at = pointAt(road, road.length - (b.kind === 'infantry' ? MARCH_BLADES : MARCH_SHOOTERS));
    out.push({ type: 'squadHold', squads: [b.spotId], x: at.x, y: at.y });
  }
  return out;
}

/**
 * Where the squads stand for the coming night, as a player who has farms outside his walls places
 * them: the infantry on whose side a farm stands goes out and holds beside that farm, on the side the
 * enemy comes from; infantry with no farm to guard, and all the bowmen, stay behind their wall.
 * A hand of a family of players sends a squad out only as often as its player is given to.
 * `posts` names the gate for a barracks' squad in place of its own side's.
 * Whatever keeps a squad is posted, a barracks or not (plan 27): a squad that is not infantry stays at
 * its house, and one that mends stands `BEHIND_BLADES` cells behind the post of the nearest infantry
 * that holds one, on the castle's side of it — at its house when there is no such infantry.
 */
export function postSquads(state: GameState, world: World, hand?: Hand, posts: Readonly<Record<string, string>> = {}): Command[] {
  const out: Command[] = [];
  if (world.land.march) return marchPosts(state, world);
  const farms = world.land.spots.filter((s) => world.content.buildings[s.kind].economic && buildingAt(state, s.id) && !buildingAt(state, s.id)!.ruined);
  /** Where the infantry that holds a post stands tonight, and the houses of those who mend. */
  const blades: Vec[] = [];
  const menders: BuildingState[] = [];
  for (const b of Object.values(state.buildings)) {
    const squad = world.content.buildings[b.kind].variants.find((v) => v.id === b.variantId)?.squad;
    if (b.kind !== 'infantry' && b.kind !== 'archers' && squad === undefined) continue;
    // A squad that begins by following the king is left with him.
    if (squad?.mode === 'follow') continue;
    if (squad !== undefined && world.content.units[squad.unit].attack.heal !== undefined) { menders.push(b); continue; }
    // The bowmen stay behind their wall: with every squad out in the field nobody is left for the rams.
    if (b.kind !== 'infantry') { out.push({ type: 'squadHome', squads: [b.spotId] }); continue; }
    const home = world.spots.get(b.spotId)!;
    // A strategy that posts by the scouts' word names the gate; the squad then always goes out.
    const named = Object.hasOwn(posts, b.spotId) ? posts[b.spotId] : undefined;
    const gateId = named ?? gateOf(world, home);
    const gate = world.land.gates.find((g) => g.id === gateId)!;
    // The farm of his side that the enemy reaches first.
    const mine = farms.filter((s) => gateOf(world, s) === gateId)
      .map((s) => centreOf(footprintOf(world, s.id)!))
      .sort((p, q) => dist(p, gate) - dist(q, gate))[0];
    if (!mine || (named === undefined && hand && hand.outward < 1 && nextRandom(hand.posts) >= hand.outward)) {
      out.push({ type: 'squadHome', squads: [b.spotId] });
      blades.push(defaultPost(state, world, b.spotId));
      continue;
    }
    // A free place within two cells and a half of the farm, the nearest to the gate.
    let best: Vec | undefined, bestD = Infinity;
    for (let dx = -2.5; dx <= 2.5; dx += 0.5) {
      for (let dy = -2.5; dy <= 2.5; dy += 0.5) {
        const p = { x: mine.x + dx, y: mine.y + dy };
        if (!standable(state, world, p)) continue;
        const d = dist(p, gate);
        if (d < bestD) { best = p; bestD = d; }
      }
    }
    out.push(best ? { type: 'squadHold', squads: [b.spotId], x: best.x, y: best.y } : { type: 'squadHome', squads: [b.spotId] });
    blades.push(best ?? defaultPost(state, world, b.spotId));
  }
  const castle = centreOf(world.land.castle);
  for (const b of menders) {
    const house = centreOf(footprintOf(world, b.spotId)!);
    const front = [...blades].sort((p, q) => dist(p, house) - dist(q, house))[0];
    let best: Vec | undefined, bestD = Infinity;
    if (front) {
      const d = Math.max(dist(front, castle), 1e-6);
      const back = Math.min(BEHIND_BLADES, d);
      const at = { x: front.x + ((castle.x - front.x) / d) * back, y: front.y + ((castle.y - front.y) / d) * back };
      // The free place nearest to that point.
      for (let dx = -1.5; dx <= 1.5; dx += 0.5) {
        for (let dy = -1.5; dy <= 1.5; dy += 0.5) {
          const p = { x: at.x + dx, y: at.y + dy };
          if (!standable(state, world, p)) continue;
          const off = Math.hypot(dx, dy);
          if (off < bestD) { best = p; bestD = off; }
        }
      }
    }
    out.push(best ? { type: 'squadHold', squads: [b.spotId], x: best.x, y: best.y } : { type: 'squadHome', squads: [b.spotId] });
  }
  return out;
}

/** Whether every soldier is at its place by its squad's post, to within half a cell. */
export function squadsInPlace(state: GameState, world: World): boolean {
  return state.units.every((u) => !u.soldier || !state.squads[u.soldier.squad]
    || dist(u, slotPoint(world, state.squads[u.soldier.squad].post, u.soldier.slot)) <= 0.5);
}

const move = (v: Vec): Command => ({ type: 'move', x: v.x, y: v.y });
const STOP: Command = { type: 'move', x: 0, y: 0 };

/** The commands that walk the king to his station by day; empty when he is there. */
export function walkToStation(state: GameState, world: World, hand: Hand): Command[] {
  const u = kingOf(state);
  if (!u || dist(u, hand.station) < 0.15) return [];
  return [move(towards(state, world, u, hand.station))];
}

/** What the king is told on this step of the night. Nothing on the steps between two looks, and while he is down. */
export function lead(state: GameState, world: World, hand: Hand): Command[] {
  if (state.tick % hand.every !== 0) return [];
  const u = kingOf(state);
  const king = world.content.king;
  if (!u || !king) return [];
  const frame = frameOf(state, world);
  const weapon = kingWeapon(state, world, king);
  // Those his weapon cannot hit are nobody to him: a king with a sword does not walk under what flies.
  const reaches = weapon.projectileSpeed !== undefined;
  const enemies = state.units.filter((e) => e.side === 'enemy' && e.hp > 0 && (reaches || !airborne(world, e)));
  const nearestOf = (list: readonly UnitState[]): UnitState | undefined => {
    let best: UnitState | undefined, bestD = Infinity;
    for (const e of list) { const d = dist(u, e); if (d < bestD) { best = e; bestD = d; } }
    return best;
  };
  // A blade does not reach through a wall: an enemy at the other side of one is not within his reach,
  // however near. (Without this a king stood by his own wall while the last marauder of a night took it
  // down from outside, and the night ran to its limit.)
  const walled = (target: UnitState): boolean => !reaches && wallBetween(world, frame, u, target);
  const out: Command[] = [];
  const ram = hand.seesRams ? nearestOf(pressingRams(state, world)) : undefined;
  const ability = kingAbility(state, world, king);
  // A volley is loosed whenever it is ready and the enemy is within its range; he does not move for it.
  const volley = (target: UnitState): void => {
    if (ability.kind !== 'volley' || state.king.abilityCooldown > 0 || state.king.volley || gapTo(world, u, target) > ability.range) return;
    out.push({ type: 'ability' });
  };
  const rush = (target: UnitState): void => {
    if (ability.kind !== 'dash') { volley(target); return; }
    if (state.king.abilityCooldown > 0 || state.king.dash || dist(u, target) > RUSH_AT || dist(u, target) < 1e-6) return;
    const d = dist(u, target);
    // Not through his own wall into the crowd behind it.
    const reach = ability.distance;
    const landing = { x: u.x + ((target.x - u.x) / d) * reach, y: u.y + ((target.y - u.y) / d) * reach };
    if (wallBetween(world, frame, u, landing) || frame.wallAt.has(cellIndex(world.grid, Math.floor(landing.x), Math.floor(landing.y)))) return;
    out.length = 0;
    out.push(move({ x: (target.x - u.x) / d, y: (target.y - u.y) / d }), { type: 'ability' });
  };

  if (hand.style === 'reckless') {
    // Straight at the nearest enemy, wherever it is and through his own walls; the rush whenever it
    // is ready; he never leaves the fight.
    // His side of the field first; when nobody is left there, whoever is nearest.
    // A ram at the wall before anyone.
    const target = ram ?? nearestOf(enemies.filter((e) => e.enemy?.lane === hand.gateId)) ?? nearestOf(enemies);
    if (!target) {
      out.push(dist(u, hand.station) < 0.15 ? STOP : move(towards(state, world, u, hand.station)));
      return out;
    }
    const d = dist(u, target);
    const gap = gapTo(world, u, target);
    const hurt = u.hp < u.maxHp * hand.careful;
    if (hurt && gap < weapon.range - 0.4 && !walled(target)) {
      // Badly hurt, he gives ground a step at a time and keeps striking from the reach of his blade.
      const back = { x: (u.x - target.x) / Math.max(d, 1e-6), y: (u.y - target.y) / Math.max(d, 1e-6) };
      const free = standable(state, world, { x: u.x + back.x * 0.6, y: u.y + back.y * 0.6 });
      out.push(move(free ? back : towards(state, world, u, world.land.kingStart)));
      return out;
    }
    out.push(gap > weapon.range * 0.9 || walled(target) ? move(towards(state, world, u, target)) : STOP);
    if (ability.kind !== 'dash') volley(target);
    else if (!hurt && state.king.abilityCooldown <= 0 && !state.king.dash && d <= RUSH_AT && d > 1e-6) {
      out.length = 0;
      out.push(move({ x: (target.x - u.x) / d, y: (target.y - u.y) / d }), { type: 'ability' });
    }
    return out;
  }

  if (hand.style === 'kite') {
    const target = nearestOf(enemies);
    if (!target) return [STOP];
    const gap = gapTo(world, u, target);
    if (gap > weapon.range - 0.05 || walled(target)) out.push(move(towards(state, world, u, target)));
    else if (gap < weapon.range - 0.4) {
      // A step straight back; with his back to a rock or a house, a step towards the castle instead.
      const d = Math.max(dist(u, target), 1e-6);
      const back = { x: (u.x - target.x) / d, y: (u.y - target.y) / d };
      const free = standable(state, world, { x: u.x + back.x * 0.6, y: u.y + back.y * 0.6 });
      out.push(move(free ? back : towards(state, world, u, world.land.kingStart)));
    } else out.push(STOP);
    return out;
  }

  if (u.hp < u.maxHp * FALL_BACK) hand.fellBack = true;
  // Back from a fall in full health, he takes his place again.
  else if (u.hp >= u.maxHp) hand.fellBack = false;
  // His lane is done when nobody is left on it and nobody is still to come by it.
  const laneDone = hand.gateId !== null
    && !state.spawns.some((s) => s.gateId === hand.gateId)
    && !enemies.some((e) => e.enemy?.lane === hand.gateId);
  const byCastle = hand.style === 'castle' || hand.fellBack || laneDone;
  const post = byCastle ? world.land.kingStart : hand.station;
  const guarded = byCastle ? centreOf(world.land.castle) : hand.station;
  // While enemies are still to come, he does not go out through a standing wall: those beyond it are
  // the wall's and the archers' business. Once the last has come, he goes and finishes whoever is left.
  // But the farms stand outside the walls, and he does not leave them to the raiders: whoever goes
  // for a mill or a mine draws him out, wall or no wall, as long as he is not badly hurt.
  const atFarm = (e: UnitState): boolean => {
    const spot = e.enemy?.targetSpot === null || e.enemy?.targetSpot === undefined ? undefined : world.spots.get(e.enemy.targetSpot);
    return spot !== undefined && world.content.buildings[spot.kind].economic;
  };
  // A ram at a wall draws him wherever it is, as long as he is not badly hurt: nothing else breaks a wall so fast.
  const target = (hand.style === 'lane' && !hand.fellBack ? ram : undefined)
    ?? nearestOf(enemies.filter((e) => dist(guarded, e) <= GUARD && !wallBetween(world, frame, guarded, e)))
    ?? (hand.style === 'lane' && !hand.fellBack ? nearestOf(enemies.filter(atFarm)) : undefined)
    ?? (state.spawns.length === 0 ? nearestOf(enemies) : undefined);
  if (!target) {
    out.push(dist(u, post) < 0.15 ? STOP : move(towards(state, world, u, post)));
    return out;
  }
  out.push(gapTo(world, u, target) > weapon.range * 0.85 || walled(target) ? move(towards(state, world, u, target)) : STOP);
  rush(target);
  return out;
}
