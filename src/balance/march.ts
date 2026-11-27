/**
 * The rows of a land of the march (plan 25): what the land is measured with. On such a land nothing
 * is struck but the castle, so a row is told from another by what it builds and nothing else: towers
 * of the three kinds by where the spots stand, towers of one kind, troops alone, the king alone.
 * They are in no general report: a land with walls has no use for them.
 */
import { CASTLE_SPOT, kindsOf, type GameState, type Level, type SpotDef, type Vec, type World } from '../sim';
import { spotsOf, worthIt } from './strategies';
import type { Strategy, Wish } from './strategy';
import { TOWER_ROLES, reachOf, roadWithin, towerPlan } from './stretches';

type TowerVariant = 'arrowtower' | 'catapult' | 'tartower';

/**
 * The tower spots in the order a row of towers builds them, the same for every such row: on a land
 * whose spots have parts of their own, the order of its table (`TOWER_ROLES`); on any other, those
 * with the most road within an arrow's reach first.
 */
function towersInOrder(world: World): SpotDef[] {
  if (Object.hasOwn(TOWER_ROLES, world.land.id)) {
    const order = Object.keys(TOWER_ROLES[world.land.id]);
    return spotsOf(world, 'tower').slice().sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  }
  const range = world.content.buildings.tower.variants.find((v) => v.id === 'arrowtower')!.attack!.range;
  return spotsOf(world, 'tower')
    .map((s, i) => ({ s, i, road: roadWithin(world, s.id, range) }))
    .sort((a, b) => b.road - a.road || a.i - b.i)
    .map((x) => x.s);
}

const castle = (level: Level): Wish => ({ spotId: CASTLE_SPOT, variantId: 'court', level });

/** The farms of a level, the mines before the mills, while the level still pays for itself. */
function farms(state: GameState, world: World, level: Level): Wish[] {
  if (!worthIt(state, world, level)) return [];
  return [
    ...spotsOf(world, 'mine').map((s): Wish => ({ spotId: s.id, variantId: 'goldmine', level })),
    ...spotsOf(world, 'mill').map((s): Wish => ({ spotId: s.id, variantId: 'windmill', level })),
  ];
}

/** The spots that take infantry: a barracks' own, and on a land where both barracks take either kind, the other too. */
const bladeSpots = (world: World): SpotDef[] => world.land.spots.filter((s) => kindsOf(s).includes('infantry'));

/** What a tower has for its reach where it stands: its aura or its shot. */
function reachAt(state: GameState, world: World, spotId: string): number {
  const b = state.buildings[spotId];
  const v = world.content.buildings.tower.variants.find((x) => x.id === b.variantId);
  return (world.land.march ? v?.aura?.march?.radius : undefined) ?? v?.aura?.radius ?? v?.attack?.range ?? 0;
}

/**
 * Where a row that knows the land posts its squads, in the order of the barracks. The rule of
 * `holdPosts` put the second squad of the serpentine on the common piece by the castle, and a chief
 * held there strikes the castle with the squad: on the last night the squads gave the chain 9 points
 * of castle. Where the two roads meet, under both tar towers of that turn and its catapult — the
 * first past the meeting, the second on the short road before it — they give 30 (50 seeds, by
 * eight pairs of places; docs/balance/changes.md).
 */
export const HOLD_PLACES: Readonly<Record<string, readonly Vec[]>> = {
  serpentine: [{ x: 6.5, y: 10.5 }, { x: 5.5, y: 12.5 }],
};

/**
 * The holding (plan 32): the infantry stands in the road under the towers. A land with places of
 * its own (`HOLD_PLACES`) has those. Every straight piece of
 * road a standing tower has in reach is a place for one squad, in its middle. The pieces every road
 * open tonight walks come first — a squad on one road holds nobody of the other — then those under
 * tar, where a held enemy burns, then the longest: the first squad takes the first place, the second
 * the next, so that two squads stand on two places and not in a pile.
 */
export function holdPosts(state: GameState, world: World, kinds: readonly string[] = ['infantry']): Record<string, Vec> {
  const known = HOLD_PLACES[world.land.id];
  if (known) {
    const squads = world.land.spots.filter((s) => { const x = state.buildings[s.id]; return x !== undefined && kinds.includes(x.kind); });
    return Object.fromEntries(squads.map((s, i) => [s.id, known[i % known.length]]));
  }
  const places: { at: Vec; all: boolean; tar: boolean; length: number; key: string }[] = [];
  const open = world.land.lanes.filter((lane) => (world.land.gates.find((g) => g.id === lane.gateId)?.firstNight ?? 1) <= state.day);
  const walkedByAll = (id: string): boolean => open.every((lane) => lane.points.some((a, i) => i + 1 < lane.points.length && `${a.x},${a.y}-${lane.points[i + 1].x},${lane.points[i + 1].y}` === id));
  for (const spot of world.land.spots) {
    const b = state.buildings[spot.id];
    if (!b || b.kind !== 'tower' || b.ruined) continue;
    for (const r of reachOf(world, spot.id, reachAt(state, world, spot.id))) {
      const whole = Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y), k = whole === 0 ? 0 : (r.from + r.to) / 2 / whole;
      places.push({ at: { x: r.a.x + (r.b.x - r.a.x) * k, y: r.a.y + (r.b.y - r.a.y) * k }, all: walkedByAll(r.id), tar: b.variantId === 'tartower', length: r.to - r.from, key: `${spot.id} ${r.id}` });
    }
  }
  places.sort((a, b) => Number(b.all) - Number(a.all) || Number(b.tar) - Number(a.tar) || b.length - a.length || (a.key < b.key ? -1 : 1));
  const out: Record<string, Vec> = {};
  let next = 0;
  for (const spot of world.land.spots) {
    const b = state.buildings[spot.id];
    if (!b || !kinds.includes(b.kind) || places.length === 0) continue;
    // Not where a squad already stands: two towers have the same piece of road in reach.
    while (next < places.length && Object.values(out).some((at) => Math.hypot(at.x - places[next].at.x, at.y - places[next].at.y) < 2)) next += 1;
    out[spot.id] = places[next % places.length].at;
    next += 1;
  }
  return out;
}

/** The barracks of a row that holds: a kind of infantry for each spot that takes infantry, in the land's order. */
const HOLD_SQUADS: readonly string[] = ['shieldbearers', 'spearmen'];

/**
 * A row that builds its farms and towers and no barracks. Two towers before anything, a mine, two
 * more, the rest of the farms and of the towers; then level by level with the castle. A variant the
 * battle does not offer is the row's fault, and the buying says so (`must`).
 */
function towersRow(id: string, title: string, variantOn: (world: World) => Record<string, TowerVariant>, hold?: readonly string[], court = 'court'): Strategy {
  return {
    id, title, king: 'lane',
    wishes: (state, world) => {
      const variants = variantOn(world);
      const towers = (level: Level): Wish[] => towersInOrder(world).map((s) => ({ spotId: s.id, variantId: variants[s.id], level, must: true }));
      // With `hold`: a barracks after the first two towers and the mine, the other after the next two.
      const squads = (level: Level): Wish[] => (hold ? bladeSpots(world).map((s, i): Wish => ({ spotId: s.id, variantId: hold[i % hold.length], level, must: true })) : []);
      const first = towers(1), farm = farms(state, world, 1), blades = squads(1);
      const keep = (level: Level): Wish => ({ ...castle(level), variantId: court });
      // The squads come after the towers and their second level. Bought among the first towers they
      // cost the row the night of the armoured column: the same row with barracks that cost nothing
      // lost nothing there, posted or not (50 seeds) — it was the gold, not the posts.
      return [
        ...first.slice(0, 2), ...farm.slice(0, 1), ...first.slice(2, 4), ...farm.slice(1), ...first.slice(4),
        keep(2), ...towers(2), ...blades, ...squads(2), ...farms(state, world, 2),
        keep(3), ...towers(3), ...squads(3), ...farms(state, world, 3),
      ];
    },
    // Shooters of a barracks stand in the road as the blades do: nobody strikes them there, and the road is what they are to reach.
    ...(hold ? { postsAt: (state, world) => holdPosts(state, world, ['infantry', 'archers']) } : {}),
  };
}

const all = (variant: TowerVariant) => (world: World): Record<string, TowerVariant> =>
  Object.fromEntries(spotsOf(world, 'tower').map((s) => [s.id, variant]));

/** Towers by the spots: tar where the road passes twice, a catapult at each turn, arrows elsewhere (`towerPlan`). */
export const TOWERS_MIX = towersRow('towers-mix', 'Башни по местам: смола, камнемёты, стрелки', towerPlan);
export const TOWERS_ARROWS = towersRow('towers-arrows', 'Только стрелковые башни', all('arrowtower'));
export const TOWERS_TAR = towersRow('towers-tar', 'Только смоляные башни', all('tartower'));
export const TOWERS_CATAPULT = towersRow('towers-catapult', 'Только камнемёты', all('catapult'));

/** The same towers with infantry in the road under them (plan 32). */
export const TOWERS_MIX_HOLD = towersRow('towers-mix-hold', 'Башни по местам и пехота под ними', towerPlan, HOLD_SQUADS);
export const TOWERS_TAR_HOLD = towersRow('towers-tar-hold', 'Только смоляные башни и пехота под ними', all('tartower'), HOLD_SQUADS);

/**
 * The wall of shields: one tar tower where the road passes twice, shieldbearers in every barracks
 * under it, and the farms to pay for their levels. No other tower. What the holding must not carry.
 */
export const SHIELDWALL: Strategy = {
  id: 'shieldwall', title: 'Стена щитоносцев под одной смоляной башней', king: 'lane',
  wishes: (state, world) => {
    const plan = towerPlan(world);
    const spot = towersInOrder(world).find((s) => plan[s.id] === 'tartower') ?? towersInOrder(world)[0];
    const tower = (level: Level): Wish[] => (spot ? [{ spotId: spot.id, variantId: 'tartower', level, must: true }] : []);
    const squads = (level: Level): Wish[] => bladeSpots(world).map((s): Wish => ({ spotId: s.id, variantId: 'shieldbearers', level, must: true }));
    return [
      ...tower(1), ...squads(1), ...farms(state, world, 1),
      castle(2), ...tower(2), ...squads(2), ...farms(state, world, 2),
      castle(3), ...tower(3), ...squads(3), ...farms(state, world, 3),
    ];
  },
  postsAt: holdPosts,
};

/** Farms and barracks, no towers: how far the troops and the king carry a land of towers. */
export const TROOPS: Strategy = {
  id: 'troops', title: 'Только войска', king: 'lane',
  wishes: (state, world) => {
    const squads = (level: Level): Wish[] => [
      ...spotsOf(world, 'infantry').map((s): Wish => ({ spotId: s.id, variantId: 'spearmen', level, must: true })),
      ...spotsOf(world, 'archers').map((s): Wish => ({ spotId: s.id, variantId: 'crossbowmen', level, must: true })),
    ];
    return [
      ...squads(1), ...farms(state, world, 1),
      castle(2), ...squads(2), ...farms(state, world, 2),
      castle(3), ...squads(3), ...farms(state, world, 3),
    ];
  },
};

/** Builds nothing: the king by himself at the end of the road. */
export const KING_ONLY: Strategy = { id: 'king-only', title: 'Один король', king: 'lane', wishes: () => [] };

export const MARCH_ROWS: readonly Strategy[] = [TOWERS_MIX, TOWERS_ARROWS, TOWERS_TAR, TOWERS_CATAPULT, TROOPS, KING_ONLY];
/**
 * Plan 33: the rows that say whether each part of the chain is needed. `towers-mix-hold` is the chain
 * as it was meant — tar inside the turns, catapults outside them, arrows by the castle, infantry in
 * the road. Each row here is that one without a part, at the same gold: the spots of the part take
 * another kind of tower (a tower costs the same whatever it is), so the row is not weaker by
 * construction. Two rows a part: either of the other two kinds in its place.
 */
const without = (part: TowerVariant, with_: TowerVariant) => (world: World): Record<string, TowerVariant> =>
  Object.fromEntries(Object.entries(towerPlan(world)).map(([id, v]) => [id, v === part ? with_ : v]));
const cut = (part: TowerVariant, with_: TowerVariant, name: string): Strategy =>
  towersRow(`mix-no${name}`, `Цепочка без ${part}: на её местах ${with_}`, without(part, with_), HOLD_SQUADS);
export const MIX_CUTS: readonly Strategy[] = [
  cut('tartower', 'arrowtower', 'tar-arrows'), cut('tartower', 'catapult', 'tar-cat'),
  cut('catapult', 'arrowtower', 'cat-arrows'), cut('catapult', 'tartower', 'cat-tar'),
  cut('arrowtower', 'catapult', 'arrow-cat'), cut('arrowtower', 'tartower', 'arrow-tar'),
];
/** One kind of tower on every spot with the infantry in the road: what one kind alone must not carry. */
export const TOWERS_ARROWS_HOLD = towersRow('towers-arrows-hold', 'Только стрелковые башни и пехота под ними', all('arrowtower'), HOLD_SQUADS);
export const TOWERS_CATAPULT_HOLD = towersRow('towers-catapult-hold', 'Только камнемёты и пехота под ними', all('catapult'), HOLD_SQUADS);
/** Tar alone with bowmen in both barracks: whether shooters in a squad are the arrows the row lacks. */
export const TOWERS_TAR_BOWMEN = towersRow('towers-tar-bowmen', 'Только смоляные башни и лучники', all('tartower'), ['bowmen', 'bowmen']);
/** The chain without its arrow towers, bowmen in the barracks or the castle that shoots in their place: whether the towers by the castle are needed at all. */
export const MIX_NOARROW_BOWMEN = towersRow('mix-noarrow-bowmen', 'Цепочка без стрелковых: камнемёты на их местах, лучники в казармах', without('arrowtower', 'catapult'), ['bowmen', 'bowmen']);
export const MIX_NOARROW_CITADEL = towersRow('mix-noarrow-citadel', 'Цепочка без стрелковых: камнемёты на их местах, цитадель', without('arrowtower', 'catapult'), HOLD_SQUADS, 'citadel');

/**
 * The first-timer of the land (plan 33): what its lesson says and no more thought than that — tar
 * inside a turn, one catapult that looks at it, a shooter by the castle; the catapult's second level
 * as soon as the castle allows, for the fire; then the same three at the other turns, and one squad of
 * shieldbearers late. The land must be passable to this row on the normal level.
 */
export const FIRST_CHAIN: Strategy = {
  id: 'first-chain', title: 'Новичок тропы: смола на петле, камнемёт, стрелковая', king: 'lane',
  wishes: (state, world) => {
    const plan = towerPlan(world);
    const order = towersInOrder(world);
    const tower = (id: string, level: Level): Wish => ({ spotId: id, variantId: plan[id], level, must: true });
    const [tar, cat, arrow] = (['tartower', 'catapult', 'arrowtower'] as const).map((v) => order.find((s) => plan[s.id] === v)!.id);
    const rest = order.filter((s) => ![tar, cat, arrow].includes(s.id));
    const squad = (level: Level): Wish[] => bladeSpots(world).slice(0, 1).map((s): Wish => ({ spotId: s.id, variantId: 'shieldbearers', level, must: true }));
    const farm = farms(state, world, 1);
    return [
      tower(tar, 1), tower(cat, 1), ...farm.slice(0, 1), tower(arrow, 1), ...farm.slice(1),
      castle(2), tower(cat, 2), tower(tar, 2), tower(arrow, 2),
      ...rest.map((s) => tower(s.id, 1)), ...rest.map((s) => tower(s.id, 2)), ...squad(1), ...squad(2), ...farms(state, world, 2),
      castle(3), ...order.map((s) => tower(s.id, 3)), ...squad(3), ...farms(state, world, 3),
    ];
  },
  postsAt: holdPosts,
};

/** The rows of plan 33 beside the older ones, asked for by name. */
export const CHAIN_ROWS: readonly Strategy[] = [...MIX_CUTS, TOWERS_ARROWS_HOLD, TOWERS_CATAPULT_HOLD, TOWERS_TAR_BOWMEN, MIX_NOARROW_BOWMEN, MIX_NOARROW_CITADEL, FIRST_CHAIN];

/** The rows of the holding (plan 32), asked for by name. */
export const HOLD_ROWS: readonly Strategy[] = [TOWERS_MIX_HOLD, TOWERS_TAR_HOLD, SHIELDWALL];
