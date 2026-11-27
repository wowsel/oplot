/**
 * Probes: a strategy made to take a locked variant where it would take another, so that a run can
 * measure the variant. The strategies never name the third variants themselves. A probe needs the
 * flags that open its variant in the battle's loadout; without them the strategy's own choice stands.
 */
import { CASTLE_SPOT, centreOf, dist, footprintOf, type Content, type FlagKey, type GameState, type Loadout, type SpotDef, type World } from '../sim';
import { CHAIN_ROWS, HOLD_ROWS, MARCH_ROWS } from './march';
import { NAMED_ROWS, STRATEGIES } from './strategies';
import type { Strategy, Wish } from './strategy';

export interface Probe {
  id: string;
  title: string;
  /** The flags the battle's loadout must turn on. */
  needs: readonly FlagKey[];
  /** The variant to take in place of the one the strategy named; undefined leaves it. */
  swap(state: GameState, world: World, spot: SpotDef | 'castle', chosen: string): string | undefined;
}

const middle = (world: World, s: SpotDef) => centreOf(footprintOf(world, s.id)!);

/** The tower nearest to each mine of the land. */
function towersByMines(world: World): Set<string> {
  const towers = world.land.spots.filter((s) => s.kind === 'tower');
  const out = new Set<string>();
  for (const mine of world.land.spots.filter((s) => s.kind === 'mine')) {
    const nearest = [...towers].sort((a, b) => dist(middle(world, a), middle(world, mine)) - dist(middle(world, b), middle(world, mine)))[0];
    if (nearest) out.add(nearest.id);
  }
  return out;
}

/** The towers whose aura of three cells would reach somebody at a wall: those within that of a wall's spot. */
function towersByWalls(world: World): Set<string> {
  const walls = world.land.spots.filter((s) => s.kind === 'wall');
  const out = new Set<string>();
  for (const tower of world.land.spots.filter((s) => s.kind === 'tower')) {
    if (walls.some((w) => dist(middle(world, tower), middle(world, w)) <= 4.5)) out.add(tower.id);
  }
  return out;
}

/** The houses of an order (plan 27): what a tower spot takes under the perk that locks the towers out. */
const ORDER_NEEDS: readonly FlagKey[] = ['unlock.mages', 'unlock.clerics'];
const house = (pick: (world: World, spot: SpotDef) => string): Probe['swap'] =>
  (_state, world, spot) => (spot !== 'castle' && spot.kind === 'tower' ? pick(world, spot) : undefined);

export const VARIANT_PROBES: readonly Probe[] = [
  { id: 'arsenal', title: 'замок — арсенал', needs: ['unlock.arsenal'], swap: (_state, _world, spot) => (spot === 'castle' ? 'arsenal' : undefined) },
  {
    id: 'tartower', title: 'башни у стен — смоляные', needs: ['unlock.tartower'],
    swap: (_state, world, spot) => (spot !== 'castle' && spot.kind === 'tower' && towersByWalls(world).has(spot.id) ? 'tartower' : undefined),
  },
  {
    // In place of the crossbowmen only: both are for what has much health.
    id: 'infiltrators', title: 'арбалетчики — лазутчики', needs: ['unlock.infiltrators'],
    swap: (_state, _world, spot, chosen) => (spot !== 'castle' && spot.kind === 'archers' && chosen === 'crossbowmen' ? 'infiltrators' : undefined),
  },
  {
    // A build with nothing that shoots (plan 29): leapers for archers, stones for arrows, a court for a
    // citadel. What flies is then out of everybody's reach but the king's with a bow.
    id: 'no-arrows', title: 'без стрел: лазутчики, камнемёты, двор', needs: ['unlock.infiltrators'],
    swap: (_state, _world, spot) => (spot === 'castle' ? 'court' : spot.kind === 'archers' ? 'infiltrators' : spot.kind === 'tower' ? 'catapult' : undefined),
  },
  // In place of the shieldbearers only (plan 30): with the spearmen gone too a run would measure the hounds let through.
  {
    id: 'berserkers', title: 'щитоносцы — берсерки', needs: ['unlock.berserkers'],
    swap: (_state, _world, spot, chosen) => (spot !== 'castle' && spot.kind === 'infantry' && chosen === 'shieldbearers' ? 'berserkers' : undefined),
  },
  // The other way round, for the gate of the pair: the spearmen give way, the shieldbearers stay.
  {
    id: 'berserkers-for-spearmen', title: 'копейщики — берсерки', needs: ['unlock.berserkers'],
    swap: (_state, _world, spot, chosen) => (spot !== 'castle' && spot.kind === 'infantry' && chosen === 'spearmen' ? 'berserkers' : undefined),
  },
  { id: 'knights', title: 'пехота — рыцари', needs: ['unlock.knights'], swap: (_state, _world, spot) => (spot !== 'castle' && spot.kind === 'infantry' ? 'knights' : undefined) },
  {
    id: 'bakery', title: 'мельницы — пекарни', needs: ['unlock.bakery'],
    swap: (_state, _world, spot) => (spot !== 'castle' && spot.kind === 'mill' ? 'bakery' : undefined),
  },
  // The strategies name the towers, which the perk locks out: without one of these three a bot under it
  // builds nothing on a tower spot. Clerics on the spot nearest to each mine — out in the field, where the
  // infantry holds by the farms and there is somebody to mend — and mages on the rest: the spots of the
  // yard among them, which alone cover a pass nobody stands in. (Before: clerics on the spots nearest to
  // the barracks, which are those of the yard; the bot then led them out to the infantry, and the rams
  // and the armoured of the pass left without a guard walked to the castle.)
  {
    id: 'order', title: 'участки башен — обители: клирики у рудников, маги на остальных', needs: ORDER_NEEDS,
    swap: house((world, spot) => (towersByMines(world).has(spot.id) ? 'clerics' : 'mages')),
  },
  { id: 'order-mages', title: 'участки башен — только маги', needs: ORDER_NEEDS, swap: house(() => 'mages') },
  { id: 'order-clerics', title: 'участки башен — только клирики', needs: ORDER_NEEDS, swap: house(() => 'clerics') },
  {
    // The pack changes the scouts' report, and the strategies choose towers by it: the tower by a deep
    // mine is pinned, or the probe would measure the shift of the other purchases and not the mine.
    id: 'deepmine', title: 'рудники — глубокие шахты', needs: ['unlock.deepmine'],
    swap: (_state, world, spot) => {
      if (spot === 'castle') return undefined;
      if (spot.kind === 'mine') return 'deepmine';
      return spot.kind === 'tower' && towersByMines(world).has(spot.id) ? 'arrowtower' : undefined;
    },
  },
];

/** The same strategy with the probe's variants in place of its own; its own stay as the fallback. Probes add up. */
export function probing(strategy: Strategy, probe: Probe): Strategy {
  return {
    ...strategy,
    id: `${strategy.id}+${probe.id}`,
    title: `${strategy.title}; ${probe.title}`,
    wishes: (state, world) => strategy.wishes(state, world).map((wish): Wish => {
      const spot = wish.spotId === CASTLE_SPOT ? 'castle' : world.spots.get(wish.spotId);
      const swapped = spot === undefined ? undefined : probe.swap(state, world, spot, wish.variantId);
      return swapped === undefined || swapped === wish.variantId ? wish : { ...wish, variantId: swapped, fallback: wish.fallback ?? wish.variantId };
    }),
  };
}

/** A loadout that turns the flags on: the perks of the content that carry them. */
export function loadoutFor(content: Content, needs: readonly FlagKey[]): Loadout {
  const perks = Object.values(content.mods).filter((m) => m.kind !== 'mutation' && needs.some((f) => m.flags?.includes(f))).map((m) => m.id);
  return { perks, mutations: [] };
}

/** A strategy by its record: `sensible`, or `sensible+bakery+deepmine` for one with probes laid over it. */
export function strategyOf(record: string): Strategy {
  const [id, ...probes] = record.split('+').map((part) => part.trim());
  let strategy = STRATEGIES.find((s) => s.id === id) ?? NAMED_ROWS.find((s) => s.id === id) ?? MARCH_ROWS.find((s) => s.id === id) ?? HOLD_ROWS.find((s) => s.id === id) ?? CHAIN_ROWS.find((s) => s.id === id);
  if (!strategy) throw new Error(`no strategy "${id}"`);
  for (const p of probes) {
    const probe = VARIANT_PROBES.find((x) => x.id === p);
    if (!probe) throw new Error(`no probe "${p}"`);
    strategy = probing(strategy, probe);
  }
  return strategy;
}
