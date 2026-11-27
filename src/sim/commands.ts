import { CASTLE_SPOT, type Level } from './defs';
import { buildingAt } from './buildings';
import { setKingMove, useAbility } from './king';
import { frameOf } from './frame';
import { startNight } from './night';
import { followKing, goHome, holdAt, keepUp, settlePosts } from './orders';
import { allowedVariants, offersAt, price, refillHp, repairCost } from './rules';
import { muster } from './squads';
import { emit, type GameState } from './state';
import type { World } from './world';

export type Command =
  | { type: 'build'; spotId: string; variantId: string }
  /** `variantId` is given only for the castle's upgrade to level 2, which is when it picks its variant. */
  | { type: 'upgrade'; spotId: string; variantId?: string }
  | { type: 'repair'; spotId: string }
  | { type: 'startNight' }
  /** The direction the player holds for the king, no longer than 1; (0, 0) stops him. By day and by night. */
  | { type: 'move'; x: number; y: number }
  /** The king's ability. Only by night. */
  | { type: 'ability' }
  /** Orders to squads, named by the spot ids of their barracks. By day and by night. */
  | { type: 'squadHold'; squads: string[]; x: number; y: number }
  | { type: 'squadFollow'; squads: string[] }
  | { type: 'squadHome'; squads: string[] };

export type Reject =
  | 'wrong-phase'
  | 'unknown-spot'
  | 'occupied'
  | 'unknown-variant'
  | 'not-built'
  | 'max-level'
  | 'castle-level'
  | 'needs-variant'
  | 'variant-fixed'
  | 'ruined'
  | 'not-ruined'
  | 'no-gold'
  | 'bad-direction'
  | 'king-down'
  | 'not-ready'
  | 'unknown-squad'
  | 'bad-point';

export type CommandResult = { ok: true } | { ok: false; reason: Reject };

const no = (reason: Reject): CommandResult => ({ ok: false, reason });
const yes: CommandResult = { ok: true };
const result = (reject: Reject | null): CommandResult => (reject === null ? yes : no(reject));

/**
 * The only way to change the game from outside. A rejected command leaves the state untouched.
 * Each command checks the phase it needs itself: commands of later plans are valid at night.
 */
export function applyCommand(state: GameState, world: World, cmd: Command): CommandResult {
  switch (cmd.type) {
    case 'build':
      return build(state, world, cmd.spotId, cmd.variantId);
    case 'upgrade':
      return upgrade(state, world, cmd.spotId, cmd.variantId);
    case 'repair':
      return repair(state, world, cmd.spotId);
    case 'startNight':
      if (state.phase !== 'day') return no('wrong-phase');
      startNight(state, world);
      return yes;
    case 'move':
      return result(setKingMove(state, cmd.x, cmd.y));
    case 'ability':
      return result(useAbility(state, world));
    case 'squadHold':
      return result(holdAt(state, world, frameOf(state, world), cmd.squads, cmd.x, cmd.y));
    case 'squadFollow':
      return result(followKing(state, world, cmd.squads));
    case 'squadHome':
      return result(goHome(state, world, cmd.squads));
  }
}

function build(state: GameState, world: World, spotId: string, variantId: string): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const spot = world.spots.get(spotId);
  if (!spot) return no('unknown-spot');
  if (buildingAt(state, spotId)) return no('occupied');
  // The building is of the kind its variant belongs to: a spot may take more kinds than one.
  const kind = offersAt(state, world, spotId).find((o) => o.variant.id === variantId)?.kind;
  if (kind === undefined) return no('unknown-variant');
  const cost = price(state, world, kind, 1, variantId);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  const b = { spotId, kind, variantId, level: 1 as Level, hp: 0, ruined: false, destroyedTonight: false, growth: 0 };
  state.buildings[spotId] = b;
  refillHp(state, world, [b]);
  // What is built may stand on a squad's post; and a barracks comes with its squad.
  settlePosts(state, world, frameOf(state, world));
  muster(state, world);
  // A squad that begins by following the king has its post where he is.
  keepUp(state, world);
  emit(state, { type: 'built', spotId });
  return yes;
}

function upgrade(state: GameState, world: World, spotId: string, variantId: string | undefined): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const b = buildingAt(state, spotId);
  if (!b) return no('not-built');
  if (b.ruined) return no('ruined');
  if (b.level >= 3) return no('max-level');
  const target = (b.level + 1) as Level;
  const picksVariant = b.kind === 'castle' && b.level === 1;
  if (picksVariant) {
    if (variantId === undefined) return no('needs-variant');
    if (!allowedVariants(state, world, 'castle').some((v) => v.id === variantId)) return no('unknown-variant');
  } else if (variantId !== undefined) {
    return no('variant-fixed');
  }
  if (b.kind !== 'castle' && state.buildings[CASTLE_SPOT].level < target) return no('castle-level');
  const cost = price(state, world, b.kind, target, picksVariant ? variantId : b.variantId);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  b.level = target;
  if (picksVariant) b.variantId = variantId!;
  refillHp(state, world, [b]);
  // A barracks of a higher level keeps more and stronger soldiers; other upgrades may change their numbers too.
  muster(state, world);
  emit(state, { type: 'upgraded', spotId, level: target });
  return yes;
}

function repair(state: GameState, world: World, spotId: string): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const b = buildingAt(state, spotId);
  if (!b) return no('not-built');
  if (!b.ruined) return no('not-ruined');
  const cost = repairCost(state, world, b);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  b.ruined = false;
  refillHp(state, world, [b]);
  // A squad may have been sent to stand on the ruin.
  settlePosts(state, world, frameOf(state, world));
  muster(state, world);
  emit(state, { type: 'repaired', spotId });
  return yes;
}
