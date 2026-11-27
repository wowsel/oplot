/**
 * The strategies of the balance run. They read the land instead of naming its spots, so that they
 * play any land: "the mill nearest to the castle", "the wall of the pass the biggest wave comes by".
 */
import {
  CASTLE_SPOT, centreOf, dist, footprintOf, gateOfSpot, scout,
  type BuildingKind, type GameState, type Level, type SpotDef, type Vec, type World,
} from '../sim';
import type { Strategy, Wish } from './strategy';

const centre = (world: World, spot: SpotDef): Vec => centreOf(footprintOf(world, spot.id)!);

/** The spots of a kind, those nearest to the castle first. */
export function spotsOf(world: World, kind: BuildingKind): SpotDef[] {
  const castle = centreOf(world.land.castle);
  return world.land.spots
    .filter((s) => s.kind === kind)
    .map((s) => ({ s, d: dist(centre(world, s), castle) }))
    .sort((a, b) => a.d - b.d)
    .map((x) => x.s);
}

/** The gate whose lane passes nearest to a spot. */
export function gateOf(world: World, spot: SpotDef): string {
  return gateOfSpot(world, spot.id);
}

/** How many enemies come through each gate on the coming night, and how many of each kind. */
export function tonight(state: GameState, world: World): Map<string, { total: number; kinds: Record<string, number> }> {
  const out = new Map<string, { total: number; kinds: Record<string, number> }>();
  for (const row of scout(state, world)) {
    const gate = out.get(row.gateId) ?? { total: 0, kinds: {} };
    gate.total += row.count;
    gate.kinds[row.enemy] = (gate.kinds[row.enemy] ?? 0) + row.count;
    out.set(row.gateId, gate);
  }
  return out;
}

/** The gates enemies come through on the coming night, the busiest first; equally busy ones in the land's order. */
export function busyGates(state: GameState, world: World): string[] {
  const waves = tonight(state, world);
  return world.land.gates
    .map((g) => g.id)
    .filter((id) => (waves.get(id)?.total ?? 0) > 0)
    .sort((a, b) => waves.get(b)!.total - waves.get(a)!.total);
}

/** The walls across the lanes of these gates, in their order; a lane without a wall gives none. */
function wallsOf(world: World, gates: readonly string[]): string[] {
  return gates.flatMap((g) => world.lanes.get(g)!.def.wallSpotId ?? []);
}

/** The walls of the passes, those of the lanes that open first before the others. */
function walls(world: World): string[] {
  return [...world.land.gates].sort((a, b) => a.firstNight - b.firstNight).flatMap((g) => world.lanes.get(g.id)!.def.wallSpotId ?? []);
}

const FIRST: Partial<Record<BuildingKind, string>> = {
  mill: 'windmill', mine: 'goldmine', archers: 'bowmen', infantry: 'spearmen', tower: 'arrowtower', wall: 'wall',
};

/** One wish per spot, each with the first variant of its kind. */
const plain = (spots: readonly SpotDef[], level: Level): Wish[] =>
  spots.map((s) => ({ spotId: s.id, variantId: FIRST[s.kind]!, level }));
const wallWishes = (world: World, level: Level): Wish[] => walls(world).map((spotId) => ({ spotId, variantId: 'wall', level }));
const castle = (variantId: string, level: Level, spare = 0): Wish => ({ spotId: CASTLE_SPOT, variantId, level, spare });

export const PASSIVE: Strategy = {
  id: 'passive', title: 'Пассивная', king: 'castle',
  wishes: () => [],
};

export const ECONOMY: Strategy = {
  id: 'economy', title: 'Только хозяйство', king: 'lane',
  wishes: (_state, world) => {
    const farms = [...spotsOf(world, 'mill'), ...spotsOf(world, 'mine')];
    return [...plain(farms, 1), castle('court', 2), ...plain(farms, 2), castle('court', 3), ...plain(farms, 3)];
  },
};

export const DEFENCE: Strategy = {
  id: 'defence', title: 'Только оборона', king: 'lane',
  wishes: (_state, world) => {
    const guards = [...spotsOf(world, 'infantry'), ...spotsOf(world, 'archers'), ...spotsOf(world, 'tower')];
    const at = (level: Level): Wish[] => [...wallWishes(world, level), ...plain(guards, level)];
    return [...at(1), castle('citadel', 2), ...at(2), castle('citadel', 3), ...at(3)];
  },
};

/**
 * How many nights the buying of bowmen looks at, the coming one among them. One is what it was before
 * plan 20a: bolts only on the very day armour or a ram is reported. Two and three were both measured
 * on the tuning seeds (docs/balance/changes.md); three won, and the number is not tuned again.
 */
export const SCOUT: { readonly nights: number } = Object.freeze({ nights: 3 });

/**
 * The gates those that fly come by tonight or in the nights the scouts look at, tonight's first. Empty
 * on a land and a night without them.
 */
export function flyersDue(state: GameState, world: World): string[] {
  const flies = (kind: string): boolean => world.content.units[kind]?.behaviour === 'flyer';
  const out: string[] = [];
  for (const [gateId, wave] of tonight(state, world)) if (Object.entries(wave.kinds).some(([kind, n]) => n > 0 && flies(kind)) && !out.includes(gateId)) out.push(gateId);
  for (const night of world.land.nights.slice(state.day, state.day + SCOUT.nights - 1)) {
    for (const w of night) if (w.units.some((u) => u.count > 0 && flies(u.enemy)) && !out.includes(w.gateId)) out.push(w.gateId);
  }
  return out;
}

/**
 * The tower spots that answer those that fly: for the gate of the nearest night they come on, the one
 * tower nearest to a mine of that gate's side — a mill's, where the side has no mine. One tower: arrows
 * on every spot took the stones from the armour and the chiefs on the other roads.
 */
export function batTowers(state: GameState, world: World): string[] {
  const gate = flyersDue(state, world)[0];
  if (gate === undefined) return [];
  const side = (kind: BuildingKind): SpotDef[] => spotsOf(world, kind).filter((s) => gateOf(world, s) === gate);
  const farm = side('mine')[0] ?? side('mill')[0];
  if (farm === undefined) return [];
  const at = centre(world, farm);
  const nearest = [...spotsOf(world, 'tower')].sort((a, b) => dist(centre(world, a), at) - dist(centre(world, b), at))[0];
  return nearest ? [nearest.id] : [];
}

/** What the scouts' report makes of a spot: spears against hounds, bolts against armour, stones against a crowd. */
export function scouted(state: GameState, world: World, spot: SpotDef): string {
  const waves = tonight(state, world);
  // The bowmen are bought for the nights at hand and not for one: a squad bought today fights tomorrow too.
  const ahead = world.land.nights.slice(state.day, state.day + SCOUT.nights - 1);
  const coming = (kind: string): boolean => ahead.some((night) => night.some((w) => w.units.some((u) => u.enemy === kind && u.count > 0)));
  const here = waves.get(gateOf(world, spot));
  const anywhere = (kind: string): boolean => [...waves.values()].some((w) => (w.kinds[kind] ?? 0) > 0);
  switch (spot.kind) {
    case 'infantry': return (here?.kinds.hound ?? 0) > 0 ? 'spearmen' : 'shieldbearers';
    case 'archers': return anywhere('armored') || anywhere('ram') || coming('armored') || coming('ram') ? 'crossbowmen' : 'bowmen';
    // Arrows on the tower that covers the farm those that fly are due at: a stone does not reach them.
    case 'tower': return !batTowers(state, world).includes(spot.id) && (here?.total ?? 0) >= 8 ? 'catapult' : 'arrowtower';
    default: return FIRST[spot.kind]!;
  }
}

/**
 * Whether a farm's level is still worth its price: its first level pays for itself in about two
 * nights, the second in about three, the third in about four, and gold that does not come back
 * before the last night is gold taken from the defence.
 */
export function worthIt(state: GameState, world: World, level: Level): boolean {
  return world.land.nights.length - state.day > level + 1;
}

/** From this day on the balanced buyer saves for the castle's second level before anything else. */
const SAVE_FROM = 5;

function sensibleWishes(state: GameState, world: World): Wish[] {
    const gates = busyGates(state, world);
    // Spots of a kind, those on the busiest lane of the coming night first.
    const facing = (kind: BuildingKind): SpotDef[] => {
      const rank = (s: SpotDef): number => { const i = gates.indexOf(gateOf(world, s)); return i < 0 ? gates.length : i; };
      return spotsOf(world, kind).map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map((x) => x.s);
    };
    const wish = (s: SpotDef, level: Level): Wish => ({ spotId: s.id, variantId: scouted(state, world, s), level });
    const mills = spotsOf(world, 'mill'), mines = spotsOf(world, 'mine'), towers = spotsOf(world, 'tower');
    const infantry = facing('infantry'), archers = facing('archers');
    const passes: Wish[] = wallsOf(world, gates).map((spotId) => ({ spotId, variantId: 'wall', level: 1 as Level }));
    // A mine is bought after the tower nearest to it.
    const guarded = mines.flatMap((m) => {
      const tower = [...towers].sort((a, b) => dist(centre(world, a), centre(world, m)) - dist(centre(world, b), centre(world, m)))[0];
      const mine = worthIt(state, world, 1) ? [wish(m, 1)] : [];
      return tower ? [wish(tower, 1), ...mine] : mine;
    });
    const farms = [...mills, ...mines], guards = [...infantry, ...archers, ...towers];
    const farm = (level: Level): Wish[] => (worthIt(state, world, level) ? farms.map((s) => wish(s, level)) : []);
    const guard = (level: Level): Wish[] => [...guards.map((s) => wish(s, level)), ...wallWishes(world, level)];
    // A wall of the second level stops what flies: the wall of the gate it is due by comes before the
    // other walls' and the towers' second level, and not before the archers': asked for earlier it took
    // the gold of those who shoot.
    const batWalls = flyersDue(state, world).flatMap((g): Wish[] => { const id = world.lanes.get(g)?.def.wallSpotId; return id === undefined ? [] : [{ spotId: id, variantId: 'wall', level: 2 }]; });
    return [
      ...mills.slice(0, 1).map((s) => wish(s, 1)), ...passes.slice(0, 1), ...infantry.slice(0, 1).map((s) => wish(s, 1)),
      ...passes.slice(1), ...archers.slice(0, 1).map((s) => wish(s, 1)), ...mills.slice(1).map((s) => wish(s, 1)),
      // The mines while the rams are far, the castle before them once they are near: they come on
      // the seventh night, and a castle of the first level does not outlast them.
      ...(state.day < SAVE_FROM && worthIt(state, world, 1) ? mines.map((s) => wish(s, 1)) : []),
      castle('citadel', 2),
      ...guarded,
      // A farm's second level pays for itself in three nights: it comes before the defence's.
      ...guard(1), ...farm(2), ...[...infantry, ...archers].map((s) => wish(s, 2)), ...batWalls, ...towers.map((s) => wish(s, 2)), ...wallWishes(world, 2), castle('citadel', 3, 8), ...farm(3), ...guard(3),
    ];
}

export const SENSIBLE: Strategy = { id: 'sensible', title: 'Разумная', king: 'lane', wishes: sensibleWishes };

/** The sensible buying with a careless player's king: the stand-in for a living player (plan 13). */
export const RECKLESS: Strategy = { id: 'reckless', title: 'Разумная, король напролом', king: 'reckless', family: true, wishes: sensibleWishes };

/**
 * The sensible buying with the king behind his wall, played as a family (plan 20a): the second hand
 * the game is read with, on the same seeds and the same players as the careless one.
 */
export const STEADY: Strategy = { id: 'steady', title: 'Разумная, король за стеной, семья', king: 'lane', family: true, wishes: sensibleWishes };

/** The careless player's king alone, with nothing built: a king is a strong fighter, not an army. */
export const ALONE: Strategy = { id: 'alone', title: 'Король напролом, без построек', king: 'reckless', wishes: () => [] };

/**
 * The two ends of the dilemma (plan 13), both with the careless player's king. The greedy one puts
 * its gold into the farms first and into the defence late; the safe one the other way round. Neither
 * should beat the balanced buying by much.
 */
function leaning(state: GameState, world: World, greedy: boolean): Wish[] {
  const gates = busyGates(state, world);
  const wish = (s: SpotDef, level: Level): Wish => ({ spotId: s.id, variantId: scouted(state, world, s), level });
  const farms = [...spotsOf(world, 'mill'), ...spotsOf(world, 'mine')];
  const guards = [...spotsOf(world, 'infantry'), ...spotsOf(world, 'archers'), ...spotsOf(world, 'tower')];
  const passes: Wish[] = wallsOf(world, gates).map((spotId) => ({ spotId, variantId: 'wall', level: 1 as Level }));
  const farm = (level: Level): Wish[] => (worthIt(state, world, level) ? farms.map((s) => wish(s, level)) : []);
  const guard = (level: Level): Wish[] => [...(level === 1 ? passes : []), ...guards.map((s) => wish(s, level)), ...wallWishes(world, level)];
  // Even the greedy one does not meet the second night with nothing: a king alone does not hold it.
  // The infantry of the side the night's biggest wave comes by.
  const rank = (s: SpotDef): number => { const i = gates.indexOf(gateOf(world, s)); return i < 0 ? gates.length : i; };
  const facing = spotsOf(world, 'infantry').map((s, i) => ({ s, i })).sort((x, y) => rank(x.s) - rank(y.s) || x.i - y.i).map((x) => x.s);
  const least = [...passes.slice(0, 1), ...facing.slice(0, 1).map((s) => wish(s, 1))];
  // The walls of tonight's passes and every squad: what the safe one has before it strengthens the castle.
  const troops = [...passes, ...[...spotsOf(world, 'infantry'), ...spotsOf(world, 'archers')].map((s) => wish(s, 1))];
  // The greedy one builds every farm before anything but that least, has no tower until its farms
  // are raised, and raises the farms a level ahead of the defence; the safe one builds the whole defence, the castle's second level with it,
  // before its first farm, and raises the defence before the farms.
  return greedy
    ? [...farm(1).slice(0, 1), ...least, ...farm(1), ...troops, castle('citadel', 2), ...farm(2), ...guard(1), castle('citadel', 3), ...farm(3), ...guard(2), ...guard(3)]
    : [...troops, castle('citadel', 2), ...guard(1), ...farm(1), ...guard(2), castle('citadel', 3), ...farm(2), ...guard(3), ...farm(3)];
}

export const GREEDY: Strategy = { id: 'greedy', title: 'Жадная: сперва хозяйство', king: 'reckless', family: true, wishes: (state, world) => leaning(state, world, true) };
export const SAFE: Strategy = { id: 'safe', title: 'Осторожная: сперва оборона', king: 'reckless', family: true, wishes: (state, world) => leaning(state, world, false) };

/** Not one of the design's four: shows how far towers and walls alone carry a battle. */
export const TOWERS: Strategy = {
  id: 'towers', title: 'Только башни', king: 'castle',
  wishes: (_state, world) => {
    const towers = spotsOf(world, 'tower').reverse();
    const at = (level: Level): Wish[] => [...plain(towers, level), ...wallWishes(world, level)];
    return [...wallWishes(world, 1).slice(0, 2), ...at(1), castle('citadel', 2), ...at(2), castle('citadel', 3), ...at(3)];
  },
};

/** Not one of the design's four: shows how far the king alone gets by striking and stepping back. */
export const KITE: Strategy = {
  id: 'kite', title: 'Король водит и бьёт', king: 'kite',
  wishes: () => [],
};

/**
 * The owner's own game, purchase by purchase (his third game, docs/balance/owner-games.json): two
 * mines and nothing else on the first day, a forward tower, the shieldbearers, a barn and the
 * crossbows, the north pass, then the castle and the upgrades. Each thing is wanted from the day he
 * bought it and not before; what the gold does not reach on its day is bought on the next.
 * It is not the owner: its squads stand where every bot's do (his crossbows went north), and its
 * king is the careless hand, which on the first two nights comes nearest to what he saw (the hand
 * behind the wall lets the second night into the yard). It is the line the nights are read with for
 * someone who builds as he does.
 */
const OWNER_DAYS: readonly (readonly [day: number, spotId: string, variantId: string, level: Level])[] = [
  [1, 'R1', 'goldmine', 1], [1, 'R2', 'goldmine', 1],
  [2, 'T4', 'arrowtower', 1],
  [3, 'BI1', 'shieldbearers', 1], [3, 'BI2', 'shieldbearers', 1], [3, 'T3', 'arrowtower', 1],
  [4, 'M1', 'granary', 1], [4, 'BA1', 'crossbowmen', 1], [4, 'BA2', 'crossbowmen', 1],
  [5, 'T1', 'arrowtower', 1], [5, 'W3', 'wall', 1],
  [6, CASTLE_SPOT, 'citadel', 2], [6, 'T1', 'arrowtower', 2], [6, 'T4', 'arrowtower', 2],
  [7, 'BA1', 'crossbowmen', 2], [7, 'BI1', 'shieldbearers', 2],
  [8, 'BI2', 'shieldbearers', 2], [8, 'BA2', 'crossbowmen', 2],
  [9, CASTLE_SPOT, 'citadel', 3],
  [10, 'T1', 'arrowtower', 3], [10, 'T4', 'arrowtower', 3], [10, 'W1', 'wall', 1], [10, 'W2', 'wall', 1],
];

export const OWNERLINE: Strategy = {
  id: 'ownerline', title: 'По покупкам владельца', king: 'reckless',
  wishes: (state) => OWNER_DAYS.filter(([day]) => day <= state.day).map(([, spotId, variantId, level]) => ({ spotId, variantId, level })),
};

/** The owner's purchases with other infantry in his two barracks. */
const ownerWith = (bi1: string, bi2: string) => (state: GameState): Wish[] =>
  OWNER_DAYS.filter(([day]) => day <= state.day).map(([, spotId, variantId, level]) => ({
    spotId, level, variantId: spotId === 'BI1' ? bi1 : spotId === 'BI2' ? bi2 : variantId,
  }));

/** How many hounds the scouts promise at a gate tonight. */
export function houndsAt(state: GameState, world: World, gateId: string): number {
  const kinds = tonight(state, world).get(gateId)?.kinds ?? {};
  return Object.entries(kinds).reduce((n, [kind, count]) => n + (world.content.units[kind]?.behaviour === 'hound' ? count : 0), 0);
}

/**
 * The posts of a mixed line: the spearmen of BI1 at the gate with a farm where the most hounds come
 * tonight, the shieldbearers of BI2 at the other gate with a farm. When the hounds are even, or
 * there are not two such gates, everyone on his own side. `swapped` posts them the wrong way round.
 */
const mixedPosts = (swapped: boolean) => (state: GameState, world: World): Record<string, string> => {
  const gates: string[] = [];
  for (const s of world.land.spots) {
    const b = state.buildings[s.id];
    if (!world.content.buildings[s.kind].economic || !b || b.ruined) continue;
    const gateId = gateOf(world, s);
    if (!gates.includes(gateId)) gates.push(gateId);
  }
  if (gates.length < 2 || !state.buildings.BI1 || !state.buildings.BI2) return {};
  const byHounds = gates.map((g) => ({ g, n: houndsAt(state, world, g) })).sort((a, b) => b.n - a.n);
  if (byHounds[0].n === byHounds[1].n) return {};
  const [hounds, other] = [byHounds[0].g, byHounds[1].g];
  return swapped ? { BI1: other, BI2: hounds } : { BI1: hounds, BI2: other };
};

/** The owner's line with spearmen in both barracks: nobody shields the buildings. */
export const OWNERSPEARS: Strategy = { id: 'ownerspears', title: 'Владелец: одни копейщики', king: 'reckless', wishes: ownerWith('spearmen', 'spearmen') };
/** The owner's line with one squad of each, posted by the scouts' word: the spearmen where the hounds come. */
export const OWNERMIXED: Strategy = { id: 'ownermixed', title: 'Владелец: копья к гончим', king: 'reckless', wishes: ownerWith('spearmen', 'shieldbearers'), posts: mixedPosts(false) };
/** The same purchases posted the wrong way round: the shieldbearers where the hounds come. */
export const OWNERMIXED_SWAPPED: Strategy = { id: 'ownermixed-swapped', title: 'Владелец: копья не к тем воротам', king: 'reckless', wishes: ownerWith('spearmen', 'shieldbearers'), posts: mixedPosts(true) };

/**
 * The owner's first recorded game (battle 87744dfe, 2026-10-05: loan, royal bow, army, masons; won with
 * 9950, the king never fell, nine nights of ten cost nothing), purchase by purchase and post by post:
 * both mines, a granary and an arrow tower on the first day; knights at the two mines from the third;
 * the Royal Court; infiltrators before the north pass; three arrow towers raised with the castle.
 * It wants the perks he had: without «Армия» its third day's knights are refused and it buys no more.
 * Its squads stand where his stood. Its king is the careless hand, which with the bow stops at nine
 * tenths of the bow's range and shoots standing; it is not his hand — he chose his gate by the night
 * and never stood where he could be reached.
 */
const OWNER6_DAYS: readonly (readonly [day: number, spotId: string, variantId: string, level: Level])[] = [
  [1, 'R2', 'goldmine', 1], [1, 'R1', 'goldmine', 1], [1, 'M1', 'granary', 1], [1, 'T3', 'arrowtower', 1],
  [2, 'T4', 'arrowtower', 1], [2, 'M2', 'granary', 1],
  [3, 'BI2', 'knights', 1], [3, 'BI1', 'knights', 1],
  [4, CASTLE_SPOT, 'court', 2], [4, 'BA2', 'infiltrators', 1],
  [5, 'R1', 'goldmine', 2], [5, 'R2', 'goldmine', 2], [5, 'W3', 'wall', 1],
  [6, 'T1', 'arrowtower', 1], [6, 'T1', 'arrowtower', 2], [6, 'T4', 'arrowtower', 2], [6, 'T3', 'arrowtower', 2], [6, 'BI2', 'knights', 2],
  [7, 'BA2', 'infiltrators', 2], [7, 'W3', 'wall', 2], [7, 'BI1', 'knights', 2], [7, 'BA1', 'infiltrators', 1], [7, 'BA1', 'infiltrators', 2],
  [8, CASTLE_SPOT, 'court', 3],
  [9, 'T3', 'arrowtower', 3], [9, 'T4', 'arrowtower', 3], [9, 'T1', 'arrowtower', 3], [9, 'BI1', 'knights', 3],
  [10, 'BI2', 'knights', 3], [10, 'BA1', 'infiltrators', 3], [10, 'BA2', 'infiltrators', 3],
];

export const OWNER6: Strategy = {
  id: 'owner6', title: 'Владелец: записанная партия', king: 'reckless',
  wishes: (state) => OWNER6_DAYS.filter(([day]) => day <= state.day).map(([, spotId, variantId, level]) => ({ spotId, variantId, level })),
  // The knights by the two mines every night; the infiltrators by the east mine on the day they were
  // hired, before the north pass from the fifth, a step west when the second squad joined them.
  postsAt: (state) => ({
    BI1: { x: 5.6, y: 9.7 }, BI2: { x: 26.0, y: 9.8 },
    BA2: state.day <= 4 ? { x: 25.2, y: 9.2 } : state.day <= 6 ? { x: 15.7, y: 6.8 } : { x: 14.3, y: 6.6 },
    BA1: { x: 16.8, y: 6.8 },
  }),
};

/** The rows of the run of the squads' roles (plan 14b). They are in no general report. */
export const ROLE_ROWS: readonly Strategy[] = [OWNERLINE, OWNERSPEARS, OWNERMIXED, OWNERMIXED_SWAPPED, RECKLESS, STEADY, GREEDY, SAFE];

/** The four strategies of the design, then the two that watch for a single thing being too strong. */
export const STRATEGIES: readonly Strategy[] = [PASSIVE, ECONOMY, DEFENCE, SENSIBLE, TOWERS, KITE, RECKLESS, ALONE, GREEDY, SAFE, STEADY, OWNERLINE];

/**
 * The owner's game under the order (battle 0d0a7c82, 2026-10-07: loan, royal bow, army, order; won with
 * 10000 — every night a thousand, the king never fell, no enemy ever in the yard), purchase by purchase
 * and post by post: both mines and a house of mages on the first day; spearmen at the east mine,
 * berserkers with clerics behind them at the west one; the Royal Court; from the fifth day a wall of
 * the second level and mages before the north pass, infiltrators and bowmen; a second house of clerics
 * on the ninth. Every gate is met at the gate. It wants the perks he had. Its king is the careless
 * hand with the bow, as in `owner6`; his own stood before the north pass from the fifth night.
 */
const OWNER7_DAYS: readonly (readonly [day: number, spotId: string, variantId: string, level: Level])[] = [
  [1, 'R1', 'goldmine', 1], [1, 'R2', 'goldmine', 1], [1, 'T3', 'mages', 1],
  [2, 'BI2', 'spearmen', 1], [2, 'M2', 'granary', 1],
  [3, 'M1', 'granary', 1], [3, 'BI1', 'berserkers', 1], [3, 'T2', 'clerics', 1],
  [4, CASTLE_SPOT, 'court', 2],
  [5, 'W3', 'wall', 1], [5, 'W3', 'wall', 2], [5, 'T1', 'mages', 1], [5, 'BA1', 'infiltrators', 1], [5, 'BA2', 'bowmen', 1],
  [6, 'R2', 'goldmine', 2], [6, 'R1', 'goldmine', 2], [6, 'M1', 'granary', 2],
  [7, 'M2', 'granary', 2], [7, 'BI1', 'berserkers', 2], [7, 'BA1', 'infiltrators', 2], [7, 'BI2', 'spearmen', 2],
  [8, 'BA2', 'bowmen', 2], [8, CASTLE_SPOT, 'court', 3],
  [9, 'T4', 'clerics', 1], [9, 'T4', 'clerics', 2], [9, 'T3', 'mages', 2], [9, 'T2', 'clerics', 2], [9, 'BI2', 'spearmen', 3], [9, 'W1', 'wall', 1],
  [10, 'BI1', 'berserkers', 3], [10, 'BA2', 'bowmen', 3], [10, 'BA1', 'infiltrators', 3], [10, 'W2', 'wall', 1], [10, 'W2', 'wall', 2], [10, 'W1', 'wall', 2],
];

/** What a row of the owner's game under the order leaves out, to see which piece carries it. */
interface Owner7Cut { id: string; title: string; drop?: readonly string[]; swap?: Readonly<Record<string, string>> }

function owner7(cut: Owner7Cut): Strategy {
  return {
    id: cut.id, title: cut.title, king: 'reckless',
    wishes: (state) => OWNER7_DAYS.filter(([day, , variantId]) => day <= state.day && !(cut.drop ?? []).includes(variantId))
      .map(([, spotId, variantId, level]) => ({ spotId, variantId: cut.swap?.[variantId] ?? variantId, level })),
    // His posts: the first house of mages by the west mine on the first night and by the east one after;
    // the infiltrators by the east mine, then before the north pass; the mages of the pass a step west
    // from the eighth day.
    postsAt: (state) => ({
      BI1: { x: 4.6, y: 9.5 }, T2: { x: 6.5, y: 9.7 }, BA2: { x: 5.8, y: 10.1 },
      BI2: { x: 26.6, y: 9.9 }, T4: { x: 24.8, y: 9.5 },
      T3: state.day <= 1 ? { x: 7.0, y: 9.6 } : { x: 25.3, y: 8.6 },
      BA1: state.day <= 6 ? { x: 25.7, y: 9.5 } : { x: 15.4, y: 6.3 },
      T1: state.day <= 7 ? { x: 14.5, y: 6.5 } : { x: 13.1, y: 6.7 },
    }),
  };
}

export const OWNER7: Strategy = owner7({ id: 'owner7', title: 'Владелец: партия под «Орденом»' });
/** The same game with one piece taken out. */
export const OWNER7_CUTS: readonly Strategy[] = [
  owner7({ id: 'owner7-noberserkers', title: 'Владелец под «Орденом»: щитоносцы вместо берсерков', swap: { berserkers: 'shieldbearers' } }),
  owner7({ id: 'owner7-noclerics', title: 'Владелец под «Орденом»: без клириков', drop: ['clerics'] }),
  owner7({ id: 'owner7-nomages', title: 'Владелец под «Орденом»: без магов', drop: ['mages'] }),
  owner7({ id: 'owner7-noarmy', title: 'Владелец под «Орденом»: арбалетчики вместо лазутчиков', swap: { infiltrators: 'crossbowmen' } }),
];

/**
 * The owner's game under the order with mutations (battle 91b278be, 2026-10-07: loan, royal bow,
 * reserve, order; horde, hardened, fragile king; won with 21340 — eight clean nights, a building
 * lost on the ninth, five on the tenth, the king never fell: "прям кайф, то что нужно"). Another
 * build than `owner7`: berserkers on both infantry spots, a house of mages and a house of clerics
 * with each, both by the gate that is pressed until the fourth night; bowmen on both archers' spots
 * before the north pass from the fifth; the mines stay at their first level. Day by day and post by
 * post as he had them at nightfall; the orders he gave by night are not played.
 */
const OWNER8_DAYS: readonly (readonly [day: number, spotId: string, variantId: string, level: Level])[] = [
  [1, 'R1', 'goldmine', 1], [1, 'R2', 'goldmine', 1], [1, 'BI1', 'berserkers', 1], [1, 'T2', 'mages', 1],
  [2, 'M1', 'windmill', 1], [2, 'T1', 'clerics', 1],
  [3, 'M2', 'windmill', 1], [3, 'BI2', 'berserkers', 1],
  [4, 'T3', 'clerics', 1], [4, 'T4', 'mages', 1],
  [5, CASTLE_SPOT, 'court', 2], [5, 'W3', 'wall', 1], [5, 'BA2', 'bowmen', 1], [5, 'BA1', 'bowmen', 1],
  [6, 'BI1', 'berserkers', 2], [6, 'BI2', 'berserkers', 2], [6, 'W3', 'wall', 2],
  [7, 'BA2', 'bowmen', 2], [7, 'BA1', 'bowmen', 2], [7, 'T4', 'mages', 2],
  [8, 'T2', 'mages', 2], [8, 'T1', 'clerics', 2],
  [10, CASTLE_SPOT, 'court', 3], [10, 'W3', 'wall', 3], [10, 'W1', 'wall', 1], [10, 'W1', 'wall', 2], [10, 'W2', 'wall', 1], [10, 'W2', 'wall', 2],
];
/** His posts at nightfall, day by day; a day not written keeps the one before it. */
const OWNER8_POSTS: Readonly<Record<number, Readonly<Record<string, Vec>>>> = {
  1: { BI1: { x: 4.0, y: 9.8 }, T2: { x: 5.4, y: 9.5 } },
  2: { BI1: { x: 26.7, y: 9.7 }, T1: { x: 25.0, y: 10.4 }, T2: { x: 25.1, y: 9.7 } },
  3: { BI1: { x: 26.7, y: 9.7 }, BI2: { x: 4.5, y: 9.6 }, T1: { x: 6.1, y: 9.7 }, T2: { x: 25.1, y: 9.7 } },
  4: { BI1: { x: 26.7, y: 9.7 }, BI2: { x: 4.5, y: 9.6 }, T1: { x: 25.8, y: 9.8 }, T2: { x: 25.1, y: 9.7 }, T3: { x: 5.9, y: 9.6 }, T4: { x: 6.0, y: 9.6 } },
  5: { BI1: { x: 26.7, y: 9.7 }, BA2: { x: 16.5, y: 6.5 }, BI2: { x: 4.5, y: 9.6 }, BA1: { x: 14.7, y: 6.6 }, T1: { x: 25.8, y: 9.8 }, T2: { x: 25.1, y: 9.7 }, T3: { x: 5.9, y: 9.6 }, T4: { x: 6.0, y: 9.6 } },
  6: { BI1: { x: 5.4, y: 9.6 }, BA2: { x: 14.4, y: 6.5 }, BI2: { x: 26.6, y: 9.7 }, BA1: { x: 16.6, y: 6.5 }, T1: { x: 6.1, y: 9.7 }, T2: { x: 6.3, y: 9.9 }, T3: { x: 25.4, y: 9.3 }, T4: { x: 25.4, y: 9.5 } },
  8: { BI1: { x: 15.6, y: 3.1 }, BA2: { x: 15.5, y: 4.6 }, BI2: { x: 26.6, y: 9.7 }, BA1: { x: 5.8, y: 10.7 }, T1: { x: 15.5, y: 4.0 }, T2: { x: 6.2, y: 10.1 }, T3: { x: 25.4, y: 9.3 }, T4: { x: 25.0, y: 9.6 } },
  9: { BI1: { x: 5.4, y: 9.9 }, BA2: { x: 14.5, y: 6.8 }, BI2: { x: 26.6, y: 9.7 }, BA1: { x: 17.0, y: 7.1 }, T1: { x: 6.0, y: 10.7 }, T2: { x: 15.6, y: 6.7 }, T3: { x: 25.4, y: 9.3 }, T4: { x: 25.0, y: 9.6 } },
  10: { BI1: { x: 5.1, y: 9.6 }, BA2: { x: 14.6, y: 6.5 }, BI2: { x: 26.8, y: 9.7 }, BA1: { x: 16.7, y: 6.6 }, T1: { x: 5.4, y: 9.7 }, T2: { x: 25.6, y: 9.7 }, T3: { x: 26.1, y: 9.6 }, T4: { x: 6.0, y: 10.0 } },
};
export const OWNER8: Strategy = {
  id: 'owner8', title: 'Владелец: партия под «Орденом» с мутациями', king: 'reckless',
  wishes: (state) => OWNER8_DAYS.filter(([day]) => day <= state.day).map(([, spotId, variantId, level]) => ({ spotId, variantId, level })),
  postsAt: (state) => {
    for (let day = state.day; day >= 1; day -= 1) if (OWNER8_POSTS[day]) return OWNER8_POSTS[day];
    return {};
  },
};

/**
 * The owner's two games on the serpentine of 2026-10-08, both perfect («супер мега изи», «EASY»; «смоляные
 * башни мега имба, я войска даже не использовал»), moved to the land of plan 33 by what each purchase
 * was for — the spots he built on are gone. On the old land his first tar tower stood where the road
 * passed twice and did 41–69% of all the damage of a night; here it is the tar of the first turn.
 *
 *  - `owner10` (battle cfafd6b7: loan, royal bow, banner, stakes; the horde): tar, farms, two squads of
 *    shieldbearers in the road, a second tar by the short road on the third day, a third tar and three
 *    arrow towers on the seventh, two catapults on the last.
 *  - `owner11` (battle d8643490: loan, royal bow, army, stakes; the horde and the hardened): two tar
 *    towers in two days, crossbowmen beside the tar from the third, arrow towers from the seventh.
 *
 * Old spot → new: his tar T1 → T2 (the first turn), T8 → T6 (the last turn, the short road's), T2 → T4;
 * his arrows T5, T6, T7 → T8, T9, T1 (and T2, T3 of the second game → T7, T3); his catapults T3, T4 → T3, T5.
 */
type Day = readonly [day: number, spotId: string, variantId: string, level: Level];
const OWNER10_DAYS: readonly Day[] = [
  [1, 'T2', 'tartower', 1], [1, 'R2', 'goldmine', 1], [1, 'R1', 'goldmine', 1], [1, 'M1', 'granary', 1],
  [2, 'BA1', 'shieldbearers', 1], [2, 'BI1', 'shieldbearers', 1],
  [3, 'M2', 'granary', 1], [3, 'T6', 'tartower', 1],
  [4, CASTLE_SPOT, 'court', 2], [4, 'T2', 'tartower', 2],
  [5, 'R1', 'goldmine', 2], [5, 'R2', 'goldmine', 2],
  [6, 'M1', 'granary', 2], [6, 'M2', 'granary', 2], [6, 'T6', 'tartower', 2], [6, 'BI1', 'shieldbearers', 2], [6, 'BA1', 'shieldbearers', 2],
  [7, 'T4', 'tartower', 1], [7, 'T4', 'tartower', 2], [7, 'T8', 'arrowtower', 1], [7, 'T8', 'arrowtower', 2], [7, 'T9', 'arrowtower', 1], [7, 'T9', 'arrowtower', 2], [7, 'T1', 'arrowtower', 1],
  [8, CASTLE_SPOT, 'court', 3], [8, 'T1', 'arrowtower', 2],
  [9, 'T2', 'tartower', 3], [9, 'T6', 'tartower', 3], [9, 'T1', 'arrowtower', 3], [9, 'T8', 'arrowtower', 3],
  [10, 'T4', 'tartower', 3], [10, 'T9', 'arrowtower', 3], [10, 'BA1', 'shieldbearers', 3], [10, 'BI1', 'shieldbearers', 3], [10, 'T3', 'catapult', 1], [10, 'T5', 'catapult', 1],
];
/** Where his squads stood at nightfall: in the road before his tar towers, and both in the last stretch from the eighth day. */
const OWNER10_POSTS: Readonly<Record<number, Readonly<Record<string, Vec>>>> = {
  2: { BI1: { x: 26.0, y: 14.5 }, BA1: { x: 26.9, y: 14.5 } },
  3: { BI1: { x: 9.5, y: 14.5 }, BA1: { x: 22.5, y: 2.5 } },
  8: { BI1: { x: 9.2, y: 10.4 }, BA1: { x: 11.0, y: 10.4 } },
};
const OWNER11_DAYS: readonly Day[] = [
  [1, 'R1', 'goldmine', 1], [1, 'R2', 'goldmine', 1], [1, 'T2', 'tartower', 1], [1, 'M1', 'granary', 1],
  [2, 'T6', 'tartower', 1], [2, 'M2', 'granary', 1],
  [3, 'BI1', 'crossbowmen', 1], [3, 'BA1', 'crossbowmen', 1],
  [4, CASTLE_SPOT, 'court', 2], [4, 'T6', 'tartower', 2],
  [5, 'R1', 'goldmine', 2], [5, 'R2', 'goldmine', 2], [5, 'M1', 'granary', 2],
  [6, 'T2', 'tartower', 2], [6, 'M2', 'granary', 2], [6, 'BI1', 'crossbowmen', 2], [6, 'BA1', 'crossbowmen', 2],
  [7, CASTLE_SPOT, 'court', 3], [7, 'T8', 'arrowtower', 1], [7, 'T9', 'arrowtower', 1],
  [8, 'T6', 'tartower', 3], [8, 'T2', 'tartower', 3], [8, 'BI1', 'crossbowmen', 3], [8, 'BA1', 'crossbowmen', 3],
  [9, 'T8', 'arrowtower', 2], [9, 'T8', 'arrowtower', 3], [9, 'T9', 'arrowtower', 2], [9, 'T9', 'arrowtower', 3], [9, 'T1', 'arrowtower', 1], [9, 'T1', 'arrowtower', 2],
  [10, 'T1', 'arrowtower', 3], [10, 'T7', 'arrowtower', 1], [10, 'T7', 'arrowtower', 2], [10, 'T7', 'arrowtower', 3], [10, 'T3', 'arrowtower', 1], [10, 'T3', 'arrowtower', 2], [10, 'T3', 'arrowtower', 3],
];
/** His crossbowmen stood on the grass beside the first tar tower, shooting into its road; by the castle on the seventh night. */
const OWNER11_POSTS: Readonly<Record<number, Readonly<Record<string, Vec>>>> = {
  3: { BI1: { x: 23.5, y: 3.6 }, BA1: { x: 9.5, y: 13.6 } },
  4: { BI1: { x: 23.5, y: 3.6 }, BA1: { x: 23.5, y: 5.6 } },
  7: { BI1: { x: 10.8, y: 10.6 }, BA1: { x: 11.0, y: 10.5 } },
  8: { BI1: { x: 23.5, y: 3.6 }, BA1: { x: 23.5, y: 5.6 } },
  9: { BI1: { x: 16.0, y: 7.5 }, BA1: { x: 15.9, y: 5.5 } },
};
function ownerRow(id: string, title: string, days: readonly Day[], posts: Readonly<Record<number, Readonly<Record<string, Vec>>>>): Strategy {
  return {
    id, title, king: 'reckless',
    wishes: (state) => days.filter(([day]) => day <= state.day).map(([, spotId, variantId, level]) => ({ spotId, variantId, level })),
    postsAt: (state) => {
      for (let day = state.day; day >= 1; day -= 1) if (posts[day]) return posts[day];
      return {};
    },
  };
}
export const OWNER10: Strategy = ownerRow('owner10', 'Владелец: «Змеиная тропа», смола и щитоносцы в дороге', OWNER10_DAYS, OWNER10_POSTS);
export const OWNER11: Strategy = ownerRow('owner11', 'Владелец: «Змеиная тропа», две смолы и арбалетчики рядом', OWNER11_DAYS, OWNER11_POSTS);
/** The loadouts those two games were played with. */
export const OWNER10_LOADOUT = { perks: ['royalBow', 'banner', 'loan', 'stakes'], mutations: ['horde'] } as const;
export const OWNER11_LOADOUT = { perks: ['army', 'royalBow', 'loan', 'stakes'], mutations: ['horde', 'hardened'] } as const;

/**
 * The owner's game on the pass (battle 05847c8e, 2026-10-08: army, royal bow, loan, order; the horde
 * and the hardened; 20000 — ten clean nights, the castle never touched, the king never fell:
 * "очень фаново но тоже изи. Процентов на 20 сложнее было бы ок"). Berserkers at the fork of the gorge
 * with a house of mages and a house of clerics behind them, the same three before the east field; two
 * more houses of mages on the river way from the sixth day; everything to its third level on days
 * eight to ten, leapers on the last. Purchase by purchase, and his squads where they stood at
 * nightfall; the two orders he gave by night are not played.
 */
const OWNER12_DAYS: readonly (readonly [day: number, spotId: string, variantId: string, level: Level])[] = [
  [1, 'R1', 'goldmine', 1], [1, 'R2', 'goldmine', 1], [1, 'T3', 'mages', 1], [1, 'BI1', 'berserkers', 1],
  [2, 'M1', 'granary', 1], [2, 'T4', 'clerics', 1],
  [3, 'M2', 'granary', 1], [3, 'BI2', 'berserkers', 1],
  [4, 'T2', 'clerics', 1],
  [5, CASTLE_SPOT, 'court', 2], [5, 'R1', 'goldmine', 2],
  [6, 'R2', 'goldmine', 2], [6, 'M2', 'granary', 2], [6, 'M1', 'granary', 2], [6, 'T5', 'mages', 1], [6, 'T1', 'mages', 1],
  [7, CASTLE_SPOT, 'court', 3],
  [8, 'BI1', 'berserkers', 2], [8, 'BI1', 'berserkers', 3], [8, 'BI2', 'berserkers', 2], [8, 'BI2', 'berserkers', 3], [8, 'W4', 'wall', 1],
  [9, 'T3', 'mages', 2], [9, 'T3', 'mages', 3], [9, 'T1', 'mages', 2], [9, 'T1', 'mages', 3], [9, 'W3', 'wall', 1],
  [10, 'T5', 'mages', 2], [10, 'T5', 'mages', 3], [10, 'BA1', 'infiltrators', 1], [10, 'BA1', 'infiltrators', 2], [10, 'BA1', 'infiltrators', 3], [10, 'BA2', 'infiltrators', 1],
];
const OWNER12_POSTS: Readonly<Record<number, Readonly<Record<string, Vec>>>> = {
  1: { BI1: { x: 14.8, y: 4.8 }, T3: { x: 14.9, y: 6.2 } },
  2: { BI1: { x: 27.4, y: 15.4 }, T3: { x: 26.4, y: 15.6 }, T4: { x: 25.1, y: 16.3 } },
  3: { BI1: { x: 14.8, y: 4.8 }, BI2: { x: 26.6, y: 15.7 }, T3: { x: 24.7, y: 14.9 }, T4: { x: 14.8, y: 6.2 } },
  4: { BI1: { x: 14.8, y: 4.8 }, BI2: { x: 26.6, y: 15.7 }, T2: { x: 25.2, y: 16.2 }, T3: { x: 24.7, y: 14.9 }, T4: { x: 14.8, y: 6.2 } },
  5: { BI1: { x: 14.8, y: 4.8 }, BI2: { x: 26.6, y: 15.7 }, T2: { x: 25.2, y: 16.2 }, T3: { x: 13.9, y: 5.4 }, T4: { x: 14.8, y: 6.2 } },
  6: { BI1: { x: 14.8, y: 4.8 }, BI2: { x: 26.6, y: 15.7 }, T1: { x: 7.4, y: 15.4 }, T2: { x: 25.2, y: 16.2 }, T3: { x: 13.9, y: 5.4 }, T4: { x: 14.8, y: 6.2 }, T5: { x: 7.8, y: 17.4 } },
  8: { BI1: { x: 14.8, y: 4.8 }, BI2: { x: 26.6, y: 15.7 }, T1: { x: 7.5, y: 15.4 }, T2: { x: 25.2, y: 16.2 }, T3: { x: 13.9, y: 5.4 }, T4: { x: 14.8, y: 6.2 }, T5: { x: 7.8, y: 17.4 } },
  10: { BI1: { x: 14.8, y: 4.8 }, BA1: { x: 15.9, y: 6.3 }, BI2: { x: 26.6, y: 15.7 }, BA2: { x: 7.5, y: 16.5 }, T1: { x: 7.3, y: 16.5 }, T2: { x: 25.2, y: 16.2 }, T3: { x: 13.9, y: 5.4 }, T4: { x: 14.8, y: 6.2 }, T5: { x: 25.1, y: 14.5 } },
};
export const OWNER12: Strategy = {
  id: 'owner12', title: 'Владелец: «Каменный перевал» под «Орденом» с ордой и закалёнными', king: 'reckless',
  wishes: (state) => OWNER12_DAYS.filter(([day]) => day <= state.day).map(([, spotId, variantId, level]) => ({ spotId, variantId, level })),
  postsAt: (state) => {
    for (let day = state.day; day >= 1; day -= 1) if (OWNER12_POSTS[day]) return OWNER12_POSTS[day];
    return {};
  },
};

/**
 * The owner's game on the pass on the hard level (battle ce2e6570, 2026-10-08: royal bow, loan, reserve,
 * order; the horde; 15000 — ten clean nights again: "что это за волны когда под конец игры выходят по 5
 * самых слабых мобов на линии. Кажется это было даже легче чем нормал"). No clerics and no berserkers:
 * four houses of mages, shieldbearers at the fork of the gorge and before the east field, crossbowmen
 * on the last three days. Purchase by purchase, and his squads where they stood at nightfall; the
 * orders he gave by night are not played.
 */
const OWNER13_DAYS: readonly (readonly [day: number, spotId: string, variantId: string, level: Level])[] = [
  [1, 'R1', 'goldmine', 1], [1, 'R2', 'goldmine', 1], [1, 'T3', 'mages', 1],
  [2, 'M1', 'granary', 1], [2, 'T2', 'mages', 1],
  [3, 'M2', 'granary', 1], [3, 'BI2', 'shieldbearers', 1], [3, 'BI1', 'shieldbearers', 1],
  [4, CASTLE_SPOT, 'court', 2],
  [5, 'T3', 'mages', 2], [5, 'T2', 'mages', 2], [5, 'T4', 'mages', 1],
  [6, 'R1', 'goldmine', 2], [6, 'R2', 'goldmine', 2], [6, 'W4', 'wall', 1],
  [7, 'M1', 'granary', 2], [7, 'M2', 'granary', 2], [7, 'BI1', 'shieldbearers', 2], [7, 'BI2', 'shieldbearers', 2], [7, 'T4', 'mages', 2],
  [8, 'T1', 'mages', 1], [8, 'T1', 'mages', 2], [8, 'W4', 'wall', 2], [8, 'BA2', 'crossbowmen', 1], [8, 'BA2', 'crossbowmen', 2], [8, 'BA1', 'crossbowmen', 1],
  [9, CASTLE_SPOT, 'court', 3], [9, 'BA1', 'crossbowmen', 2],
  [10, 'W4', 'wall', 3], [10, 'T3', 'mages', 3], [10, 'T2', 'mages', 3], [10, 'T1', 'mages', 3],
];
const OWNER13_POSTS: Readonly<Record<number, Readonly<Record<string, Vec>>>> = {
  1: { T3: { x: 14.1, y: 7.8 } },
  2: { T2: { x: 24.7, y: 15.3 }, T3: { x: 24.7, y: 15.5 } },
  3: { BI1: { x: 27.3, y: 15.4 }, BI2: { x: 14.8, y: 5.0 }, T2: { x: 15.2, y: 6.8 }, T3: { x: 25.2, y: 15.4 } },
  4: { BI1: { x: 27.3, y: 15.4 }, BI2: { x: 14.8, y: 5.0 }, T2: { x: 15.2, y: 5.0 }, T3: { x: 26.4, y: 14.8 } },
  5: { BI1: { x: 27.3, y: 15.4 }, BI2: { x: 14.8, y: 5.0 }, T2: { x: 15.2, y: 5.0 }, T3: { x: 26.4, y: 14.8 }, T4: { x: 26.2, y: 15.5 } },
  6: { BI1: { x: 27.1, y: 15.0 }, BI2: { x: 14.8, y: 5.0 }, T2: { x: 15.2, y: 5.0 }, T3: { x: 26.1, y: 15.5 }, T4: { x: 7.5, y: 16.6 } },
  7: { BI1: { x: 27.1, y: 15.0 }, BI2: { x: 14.1, y: 4.1 }, T2: { x: 15.2, y: 5.0 }, T3: { x: 26.1, y: 15.5 }, T4: { x: 7.5, y: 16.6 } },
  8: { BI1: { x: 27.1, y: 15.0 }, BA1: { x: 15.0, y: 5.2 }, BI2: { x: 14.1, y: 4.1 }, BA2: { x: 7.5, y: 14.5 }, T1: { x: 7.5, y: 16.5 }, T2: { x: 15.2, y: 5.0 }, T3: { x: 26.1, y: 15.5 }, T4: { x: 7.5, y: 16.6 } },
  9: { BI1: { x: 27.1, y: 15.0 }, BA1: { x: 15.0, y: 5.2 }, BI2: { x: 14.1, y: 4.1 }, BA2: { x: 26.3, y: 15.7 }, T1: { x: 7.5, y: 16.5 }, T2: { x: 15.2, y: 5.0 }, T3: { x: 26.1, y: 15.5 }, T4: { x: 7.7, y: 17.2 } },
  10: { BI1: { x: 27.1, y: 15.0 }, BA1: { x: 15.0, y: 5.2 }, BI2: { x: 14.1, y: 4.1 }, BA2: { x: 26.3, y: 15.7 }, T1: { x: 7.5, y: 16.5 }, T2: { x: 15.2, y: 5.0 }, T3: { x: 26.1, y: 15.5 }, T4: { x: 25.1, y: 14.3 } },
};
export const OWNER13: Strategy = {
  id: 'owner13', title: 'Владелец: «Каменный перевал» на тяжёлом под «Орденом», одни маги', king: 'reckless',
  wishes: (state) => OWNER13_DAYS.filter(([day]) => day <= state.day).map(([, spotId, variantId, level]) => ({ spotId, variantId, level })),
  postsAt: (state) => {
    for (let day = state.day; day >= 1; day -= 1) if (OWNER13_POSTS[day]) return OWNER13_POSTS[day];
    return {};
  },
};

/**
 * The owner's lost game on the hard level with both mutations (battle f05271ba, 2026-10-08: royal bow,
 * loan, reserve, order; the horde and the hardened; five clean nights, a fall and two buildings on the
 * sixth, the castle on the seventh: "А вот это было жестко. Это скорей уровень кошмар"). It was played
 * on Greenford, not on the pass. Four houses of mages and two squads of shieldbearers, all of the first
 * level on the sixth night, standing by the two mines and at the north wall. Purchase by purchase, and
 * his squads where they stood at nightfall; the orders he gave by night are not played.
 */
const OWNER14_DAYS: readonly (readonly [day: number, spotId: string, variantId: string, level: Level])[] = [
  [1, 'R1', 'goldmine', 1], [1, 'R2', 'goldmine', 1], [1, 'BI1', 'shieldbearers', 1], [1, 'T2', 'mages', 1],
  [2, 'M1', 'granary', 1],
  [3, 'M2', 'granary', 1], [3, 'BI2', 'shieldbearers', 1], [3, 'T1', 'mages', 1],
  [4, CASTLE_SPOT, 'court', 2],
  [5, 'W3', 'wall', 1], [5, 'W3', 'wall', 2], [5, 'T3', 'mages', 1], [5, 'T4', 'mages', 1], [5, 'M1', 'granary', 2],
  [6, 'R2', 'goldmine', 2], [6, 'R1', 'goldmine', 2], [6, 'M2', 'granary', 2],
  [7, 'T2', 'mages', 2], [7, 'T1', 'mages', 2], [7, 'T3', 'mages', 2],
];
const OWNER14_POSTS: Readonly<Record<number, Readonly<Record<string, Vec>>>> = {
  1: { BI1: { x: 4.7, y: 9.5 }, T2: { x: 5.9, y: 9.8 } },
  2: { BI1: { x: 28.1, y: 9.4 }, T2: { x: 26.6, y: 9.6 } },
  3: { BI1: { x: 28.1, y: 9.4 }, BI2: { x: 5.0, y: 9.6 }, T1: { x: 5.8, y: 9.4 }, T2: { x: 26.6, y: 9.6 } },
  5: { BI1: { x: 28.1, y: 9.4 }, BI2: { x: 5.0, y: 9.6 }, T1: { x: 5.8, y: 9.4 }, T2: { x: 26.6, y: 9.6 }, T3: { x: 14.6, y: 6.4 }, T4: { x: 16.5, y: 6.5 } },
  7: { BI1: { x: 5.3, y: 9.6 }, BI2: { x: 26.8, y: 9.8 }, T1: { x: 6.0, y: 9.7 }, T2: { x: 16.7, y: 6.9 }, T3: { x: 14.3, y: 6.3 }, T4: { x: 25.9, y: 9.5 } },
};
export const OWNER14: Strategy = {
  id: 'owner14', title: 'Владелец: «Зелёный брод» на тяжёлом под «Орденом», орда и закалённые', king: 'reckless',
  wishes: (state) => OWNER14_DAYS.filter(([day]) => day <= state.day).map(([, spotId, variantId, level]) => ({ spotId, variantId, level })),
  postsAt: (state) => {
    for (let day = state.day; day >= 1; day -= 1) if (OWNER14_POSTS[day]) return OWNER14_POSTS[day];
    return {};
  },
};

/**
 * The owner's won game on Greenford on the hard level with the horde (battle 774cba30, 2026-10-08: royal
 * bow, loan, reserve, order; the castle at 67% at worst, the king fell three times: "Очень хорошо,
 * понравилось"). Berserkers, clerics and mages; bowmen from the fifth day. Purchase by purchase, and his
 * squads where they stood at nightfall; the orders he gave by night are not played.
 */
const OWNER15_DAYS: readonly (readonly [day: number, spotId: string, variantId: string, level: Level])[] = [
  [1, 'R1', 'goldmine', 1], [1, 'R2', 'goldmine', 1], [1, 'T3', 'mages', 1],
  [2, 'M1', 'granary', 1], [2, 'M2', 'granary', 1],
  [3, 'BI1', 'berserkers', 1], [3, 'T2', 'clerics', 1], [3, 'BI2', 'berserkers', 1],
  [4, CASTLE_SPOT, 'court', 2],
  [5, 'W3', 'wall', 1], [5, 'T1', 'clerics', 1], [5, 'T4', 'mages', 1], [5, 'BA2', 'bowmen', 1], [5, 'BA1', 'bowmen', 1], [5, 'W3', 'wall', 2],
  [6, 'R1', 'goldmine', 2], [6, 'R2', 'goldmine', 2], [6, 'M2', 'granary', 2],
  [7, 'M1', 'granary', 2], [7, 'T3', 'mages', 2], [7, 'T4', 'mages', 2], [7, 'BA1', 'bowmen', 2],
  [8, 'BI1', 'berserkers', 2], [8, 'BI2', 'berserkers', 2], [8, 'T2', 'clerics', 2], [8, 'T1', 'clerics', 2],
  [9, CASTLE_SPOT, 'court', 3], [9, 'BA2', 'bowmen', 2],
  [10, 'BI1', 'berserkers', 3], [10, 'BI2', 'berserkers', 3], [10, 'T2', 'clerics', 3], [10, 'W3', 'wall', 3], [10, 'W2', 'wall', 1], [10, 'W1', 'wall', 1],
];
const OWNER15_POSTS: Readonly<Record<number, Readonly<Record<string, Vec>>>> = {
  1: { T3: { x: 7.1, y: 10.0 } },
  2: { T3: { x: 25.9, y: 9.6 } },
  3: { BI1: { x: 4.5, y: 9.6 }, BI2: { x: 26.8, y: 9.5 }, T2: { x: 5.7, y: 9.5 }, T3: { x: 25.6, y: 9.6 } },
  5: { BI1: { x: 4.5, y: 9.6 }, BA2: { x: 14.3, y: 6.7 }, BI2: { x: 26.8, y: 9.5 }, BA1: { x: 16.7, y: 6.7 }, T1: { x: 25.8, y: 9.6 }, T2: { x: 5.7, y: 9.5 }, T3: { x: 25.6, y: 9.6 }, T4: { x: 5.6, y: 9.7 } },
  7: { BI1: { x: 4.5, y: 9.6 }, BA2: { x: 14.2, y: 6.7 }, BI2: { x: 26.8, y: 9.5 }, BA1: { x: 25.5, y: 8.2 }, T1: { x: 25.8, y: 9.6 }, T2: { x: 5.7, y: 9.5 }, T3: { x: 16.1, y: 6.3 }, T4: { x: 5.6, y: 9.7 } },
  8: { BI1: { x: 15.6, y: 2.9 }, BA2: { x: 26.4, y: 9.4 }, BI2: { x: 5.4, y: 9.6 }, BA1: { x: 16.4, y: 4.3 }, T1: { x: 15.6, y: 3.4 }, T2: { x: 6.1, y: 9.7 }, T3: { x: 5.8, y: 9.8 }, T4: { x: 24.7, y: 8.8 } },
  9: { BI1: { x: 3.7, y: 9.3 }, BA2: { x: 14.6, y: 6.6 }, BI2: { x: 27.2, y: 9.5 }, BA1: { x: 16.7, y: 6.8 }, T1: { x: 5.0, y: 9.7 }, T2: { x: 25.6, y: 9.4 }, T3: { x: 5.5, y: 10.1 }, T4: { x: 25.4, y: 8.8 } },
  10: { BI1: { x: 5.1, y: 9.6 }, BA2: { x: 15.4, y: 6.7 }, BI2: { x: 27.2, y: 9.7 }, BA1: { x: 25.2, y: 8.3 }, T1: { x: 6.7, y: 9.7 }, T2: { x: 25.6, y: 9.7 }, T3: { x: 6.8, y: 8.0 }, T4: { x: 25.2, y: 8.2 } },
};
type OwnerDays = readonly (readonly [day: number, spotId: string, variantId: string, level: Level])[];
const scriptRow = (id: string, title: string, days: OwnerDays, posts: Readonly<Record<number, Readonly<Record<string, Vec>>>>): Strategy => ({
  id, title, king: 'reckless',
  wishes: (state) => days.filter(([day]) => day <= state.day).map(([, spotId, variantId, level]) => ({ spotId, variantId, level })),
  postsAt: (state) => {
    for (let day = state.day; day >= 1; day -= 1) if (posts[day]) return posts[day];
    return {};
  },
});
export const OWNER15 = scriptRow('owner15', 'Владелец: «Зелёный брод» на тяжёлом под «Орденом» с ордой, победа', OWNER15_DAYS, OWNER15_POSTS);

/**
 * An owner's row that raises the castle as soon as it can (the owner, 2026-10-08: "срезать процентов на 40
 * апгрейд самого замка"): his purchases of the day first, as he made them, and then the castle's next
 * level — in the variant he chose — with what gold is left, whatever day he took it on himself.
 */
const castleSoon = (base: Strategy, days: OwnerDays): Strategy => ({
  ...base, id: `${base.id}-castle`, title: `${base.title}; замок — как только хватает золота`,
  wishes: (state) => {
    const own = days.filter(([day, spotId]) => day <= state.day && spotId !== CASTLE_SPOT).map(([, spotId, variantId, level]) => ({ spotId, variantId, level }));
    const variantId = days.find(([, spotId]) => spotId === CASTLE_SPOT)?.[2] ?? 'court';
    return [...own, { spotId: CASTLE_SPOT, variantId, level: 2 as Level }, { spotId: CASTLE_SPOT, variantId, level: 3 as Level }];
  },
});
export const OWNER12_CASTLE = castleSoon(OWNER12, OWNER12_DAYS);
export const OWNER13_CASTLE = castleSoon(OWNER13, OWNER13_DAYS);
export const OWNER14_CASTLE = castleSoon(OWNER14, OWNER14_DAYS);
export const OWNER15_CASTLE = castleSoon(OWNER15, OWNER15_DAYS);

/** Rows that play only with a loadout of their own, and so are in no general list: asked for by name (`strategyOf`). */
export const NAMED_ROWS: readonly Strategy[] = [OWNER6, OWNER7, ...OWNER7_CUTS, OWNER8, OWNER10, OWNER11, OWNER12, OWNER13, OWNER14, OWNER15, OWNER12_CASTLE, OWNER13_CASTLE, OWNER14_CASTLE, OWNER15_CASTLE];
