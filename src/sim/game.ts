import { CASTLE_SPOT } from './defs';
import { newKingState, placeKing } from './king';
import { inContentOrder, initialModState, loadoutProblem } from './mods/own';
import { nightSeed } from './rng';
import { dayLimit, refillHp, startGold } from './rules';
import type { BuildingState, GameState, Loadout } from './state';
import type { World } from './world';

export interface NewGameOptions {
  seed: number;
  loadout?: Loadout;
}

export function createGame(world: World, opts: NewGameOptions): GameState {
  const seed = opts.seed | 0;
  const asked: Loadout = { perks: [...(opts.loadout?.perks ?? [])], mutations: [...(opts.loadout?.mutations ?? [])] };
  const problem = loadoutProblem(world.content, asked, world.land.id);
  if (problem) throw new Error(problem);
  // The same perks and mutations give the same battle, whichever slots the player put them in.
  const loadout = inContentOrder(world.content, asked);
  const castle: BuildingState = {
    spotId: CASTLE_SPOT, kind: 'castle', variantId: null, level: 1, hp: 0, ruined: false, destroyedTonight: false, growth: 0,
  };
  const state: GameState = {
    landId: world.land.id,
    seed,
    rng: nightSeed(seed, 1),
    day: 1,
    phase: 'day',
    gold: 0,
    buildings: { [CASTLE_SPOT]: castle },
    nightScores: [],
    loadout,
    modState: initialModState(world.content, loadout),
    timers: [],
    dayTicksLeft: null,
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
  // Everything a modifier may change is filled in once the loadout is in place.
  state.gold = startGold(state, world);
  refillHp(state, world, [castle]);
  state.dayTicksLeft = dayLimit(state, world);
  placeKing(state, world);
  return state;
}
