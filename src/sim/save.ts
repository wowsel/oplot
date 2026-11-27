import { CASTLE_SPOT, type BuildingKind, type Content, type Level } from './defs';
import { buildingAt, buildingsInOrder } from './buildings';
import { frameOf } from './frame';
import { inContentOrder, isValidModState, loadoutProblem } from './mods/own';
import type { Json } from './mods/types';
import { newKingState, placeKing } from './king';
import { nightSeed } from './rng';
import { keepUp, settlePosts } from './orders';
import { allowedVariants, dayLimit, kindsOf, refillHp, squadOf, staysRuined } from './rules';
import { muster } from './squads';
import type { BuildingState, GameState, Loadout, SquadMode } from './state';
import { createWorld, type World } from './world';

export interface SavedBuilding {
  spotId: string;
  variantId: string | null;
  level: Level;
  ruined: boolean;
  growth: number;
}

export interface SavedSquad {
  /** Spot id of the barracks. */
  spotId: string;
  mode: SquadMode;
  /** The squad's post. */
  x: number;
  y: number;
}

export interface SaveV2 {
  version: 2;
  landId: string;
  seed: number;
  day: number;
  gold: number;
  buildings: SavedBuilding[];
  nightScores: number[];
  loadout: Loadout;
  modState: Record<string, Json>;
  dayTicksLeft: number | null;
  /** One entry per squad on the field. */
  squads: SavedSquad[];
}

/** Snapshot of a battle. Only days are saved: a night closed half-way is replayed from its day. */
export function toSave(state: GameState, world: World): SaveV2 {
  if (state.phase !== 'day') throw new Error(`cannot save during ${state.phase}`);
  return {
    version: 2,
    landId: state.landId,
    seed: state.seed,
    day: state.day,
    gold: state.gold,
    buildings: buildingsInOrder(state, world).map((b) => ({
      spotId: b.spotId,
      variantId: b.variantId,
      level: b.level,
      ruined: b.ruined,
      growth: b.growth,
    })),
    nightScores: [...state.nightScores],
    loadout: { perks: [...state.loadout.perks], mutations: [...state.loadout.mutations] },
    modState: structuredClone(state.modState),
    dayTicksLeft: state.dayTicksLeft,
    // In the order of the land's spots, like the buildings.
    squads: world.land.spots.filter((spot) => Object.hasOwn(state.squads, spot.id)).map((spot) => {
      const s = state.squads[spot.id];
      return { spotId: spot.id, mode: s.mode, x: s.post.x, y: s.post.y };
    }),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');

/**
 * Rebuilds a battle from stored data. Returns null for anything that is not a valid save; never throws.
 * The caller makes the battle's world with `createWorld(content, state.landId)`.
 */
export function fromSave(raw: unknown, content: Content): GameState | null {
  try {
    return parse(raw, content);
  } catch {
    return null;
  }
}

function parse(raw: unknown, given: Content): GameState | null {
  if (!isObject(raw) || raw.version !== 2) return null;
  if (typeof raw.landId !== 'string' || !Object.hasOwn(given.lands, raw.landId)) return null;
  const world = createWorld(given, raw.landId);
  // The data as the land has it (plan 34): a save is checked against what its battle is played with.
  const content = world.content;
  if (typeof raw.seed !== 'number' || raw.seed !== (raw.seed | 0)) return null;
  if (!isCount(raw.day) || raw.day < 1 || raw.day > content.economy.nights) return null;
  if (!isCount(raw.gold)) return null;
  if (!Array.isArray(raw.nightScores) || !raw.nightScores.every(isCount)) return null;
  if (raw.nightScores.length !== raw.day - 1) return null;
  // A save that says nothing of a loadout is one of a battle without perks; one that says it wrongly is refused.
  const rawLoadout = raw.loadout === undefined ? { perks: [], mutations: [] } : raw.loadout;
  const rawModState = raw.modState === undefined && raw.loadout === undefined ? {} : raw.modState;
  if (!isObject(rawLoadout) || !isStrings(rawLoadout.perks) || !isStrings(rawLoadout.mutations)) return null;
  const loadout: Loadout = { perks: [...rawLoadout.perks], mutations: [...rawLoadout.mutations] };
  if (loadoutProblem(content, loadout, raw.landId) !== null) return null;
  const ordered = inContentOrder(content, loadout);
  if (ordered.perks.join() !== loadout.perks.join() || ordered.mutations.join() !== loadout.mutations.join()) return null;
  if (!isObject(rawModState) || !isValidModState(content, loadout, rawModState)) return null;
  if (raw.dayTicksLeft !== null && !isCount(raw.dayTicksLeft)) return null;
  if (!Array.isArray(raw.buildings) || !Array.isArray(raw.squads)) return null;

  // The rules are asked with the loadout already in place: what a save may contain depends on it.
  const state: GameState = {
    landId: world.land.id,
    seed: raw.seed,
    rng: nightSeed(raw.seed, raw.day),
    day: raw.day,
    phase: 'day',
    gold: raw.gold,
    buildings: {},
    nightScores: [...(raw.nightScores as number[])],
    loadout,
    modState: structuredClone(rawModState) as Record<string, Json>,
    timers: [],
    dayTicksLeft: raw.dayTicksLeft as number | null,
    tick: 0,
    units: [],
    nextUnitId: 1,
    spawns: [],
    pulledTicks: 0,
    squads: {},
    projectiles: [],
    nextProjectileId: 1,
    reload: {},
    king: newKingState(),
    events: [],
  };

  // First the shape of every building, then the rules: the rules are asked with all buildings in place.
  const parsed: BuildingState[] = [];
  const seen = new Set<string>();
  for (const item of raw.buildings as unknown[]) {
    if (!isObject(item) || typeof item.spotId !== 'string' || seen.has(item.spotId)) return null;
    seen.add(item.spotId);
    // A spot that takes more kinds than one has a building of the kind its variant belongs to: the
    // spot's own kind is tried first. The rules below say whether that variant is allowed.
    const spot = item.spotId === CASTLE_SPOT ? undefined : world.spots.get(item.spotId);
    const kind: BuildingKind | undefined = item.spotId === CASTLE_SPOT ? 'castle'
      : spot && (kindsOf(spot).find((k) => world.content.buildings[k].variants.some((v) => v.id === item.variantId)) ?? spot.kind);
    if (!kind) return null;
    if (item.level !== 1 && item.level !== 2 && item.level !== 3) return null;
    if (typeof item.ruined !== 'boolean' || !isCount(item.growth)) return null;
    if (item.variantId !== null && typeof item.variantId !== 'string') return null;
    parsed.push({
      spotId: item.spotId,
      kind,
      variantId: item.variantId,
      level: item.level,
      hp: 0,
      ruined: item.ruined,
      destroyedTonight: false,
      growth: item.growth,
    });
  }
  const castle = parsed.find((b) => b.spotId === CASTLE_SPOT);
  if (!castle || castle.ruined) return null;
  if (parsed.some((b) => b.level > castle.level)) return null;
  for (const b of parsed) state.buildings[b.spotId] = b;

  for (const b of parsed) {
    if (b.ruined && !staysRuined(state, world, b)) return null;
    const castleWithoutVariant = b.kind === 'castle' && b.level === 1;
    const variantOk = castleWithoutVariant
      ? b.variantId === null
      : allowedVariants(state, world, b.kind).some((v) => v.id === b.variantId);
    if (!variantOk) return null;
  }

  // Health is filled in last, with every building in place and checked.
  refillHp(state, world, parsed.filter((b) => !b.ruined));

  // The day's countdown exists exactly when a modifier limits the day. A countdown longer than the
  // limit is cut to it rather than refused: the limit is a balance number and may change between versions.
  const limit = dayLimit(state, world);
  const left = state.dayTicksLeft;
  if (limit === null ? left !== null : left === null || left < 1) return null;
  if (limit !== null) state.dayTicksLeft = Math.min(left!, limit);
  placeKing(state, world);

  // A squad may be saved only for a barracks that has one, once, with a post inside the land. A post
  // where nobody can stand any more is moved, not refused: the land's data may change between versions.
  const frame = frameOf(state, world);
  for (const item of raw.squads as unknown[]) {
    if (!isObject(item) || typeof item.spotId !== 'string' || Object.hasOwn(state.squads, item.spotId)) return null;
    const b = buildingAt(state, item.spotId);
    if (!b || squadOf(state, world, b) === null) return null;
    if (item.mode !== 'hold' && item.mode !== 'follow') return null;
    const { x, y } = item;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (x < 0 || y < 0 || x >= world.grid.w || y >= world.grid.h) return null;
    state.squads[item.spotId] = { post: { x, y }, mode: item.mode };
  }
  settlePosts(state, world, frame);
  keepUp(state, world);
  muster(state, world);
  return state;
}
