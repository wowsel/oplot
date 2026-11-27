/**
 * Shapes of modifiers: perks, mutations and the effects of building variants. A modifier is a module
 * in src/content; the simulation only knows these types.
 */
import type { AbilityDef, BuildingAttackDef, BuildingKind, DamageType, PerLevel, Side, UnitAttackDef } from '../defs';
import type { BuildingState, DamageSource, GameState, UnitState } from '../state';
import type { World } from '../world';
import type { ActiveMod } from './active';

/** Values that survive JSON: what a modifier may keep in the game state. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** Numbers a modifier may change. */
export type StatKey =
  | 'unit.maxHp'
  | 'unit.speed'
  | 'unit.damage'
  | 'king.respawnSec'
  | 'king.abilityCooldownSec'
  | 'building.maxHp'
  | 'building.income'
  | 'building.fallenIncomePct'
  | 'building.repairCost'
  | 'building.damage'
  | 'stoneDiscountPct'
  | 'startGold'
  | 'dayLimitTicks';

/**
 * How a rule changes a number. They are applied in this order whatever the order of the modifiers:
 * every `add`, then every `mul`, then `atLeast` (the largest wins), then `atMost` (the smallest wins).
 */
export type StatOp = 'add' | 'mul' | 'atLeast' | 'atMost';

/** Which subjects a rule applies to. An empty filter means all of them. */
export interface Only {
  /** Only the building that carries the modifier (for effects of building variants). */
  owner?: true;
  /** Only buildings of these kinds. */
  kinds?: readonly BuildingKind[];
  /** Only units of this side. */
  side?: Side;
  /** Only units of these kinds. */
  units?: readonly string[];
}

/** What a number belongs to: a building, a kind of unit, or the battle as a whole. */
export type Subject = BuildingState | UnitSubject | null;

export interface UnitSubject {
  unit: string;
  side: Side;
}

export interface StatRule {
  stat: StatKey;
  op: StatOp;
  /** One number, or one per level: of the owner if the modifier has one, otherwise of the subject. */
  value: number | PerLevel;
  only?: Only;
}

/** Switches that the rules read. On when any active modifier lists it. */
export type FlagKey = 'allBuildingsRuin' | 'kingStaysFallen' | 'keepGrowthWhenFallen' | `unlock.${string}` | `lock.${string}`;

/** Records a modifier may put in place of the usual one. */
export interface RecordSlots {
  /** The shot of a building: its variant's own, unless a modifier puts another in its place. Taken as written, whatever the level. */
  'building.attack': BuildingAttackDef | null;
  'king.weapon': UnitAttackDef;
  'king.ability': AbilityDef;
}

export type RecordRule = {
  [K in keyof RecordSlots]: {
    slot: K;
    /** One record, or one per level of the owner (or of the subject, when there is no owner). */
    value: RecordSlots[K] | readonly [RecordSlots[K], RecordSlots[K], RecordSlots[K]];
    only?: Only;
  };
}[keyof RecordSlots];

/** One group of enemies entering together through one gate. */
export interface SubwaveDef {
  /** Seconds from the start of the night. */
  atSec: number;
  gateId: string;
  units: readonly { enemy: string; count: number }[];
  /** The pack is bound to its gate: nobody merges it with another group nor splits it between gates. */
  bound?: true;
}

export type NightSchedule = readonly SubwaveDef[];

export interface BuildingHit {
  building: BuildingState;
  amount: number;
  source: DamageSource;
}

export interface UnitHit {
  unit: UnitState;
  /** Health the hit takes, after armour. */
  amount: number;
  damageType: DamageType;
  source: DamageSource;
}

/** A countdown a modifier started during a night. */
export interface Timer {
  modId: string;
  ticksLeft: number;
  data: Json;
}

export interface ModCtx {
  state: GameState;
  world: World;
  /** The building whose variant carries this modifier; null for perks and mutations. */
  owner: BuildingState | null;
  /** The id of the modifier whose handler is called: what it names itself with in `addTimer` and `triggered`. */
  modId: string;
  /**
   * The list this modifier stands in. A handler asks the rules through it (`statIn(ctx.mods, …)`,
   * `maxHp(state, world, b, ctx.mods)`) and never builds a list of its own.
   */
  mods: readonly ActiveMod[];
}

/** A perk helps the player; a mutation makes the battle harder and the score larger. */
export type ModKind = 'perk' | 'mutation';

/** What a perk is about. A loadout holds at most one perk of a group. */
export type PerkGroup = 'economy' | 'king' | 'army' | 'fort';

export interface ModDef {
  id: string;
  /**
   * Which half of a loadout the modifier belongs to. Every entry of the game's own modifiers says it;
   * the modifiers of building variants have none. One without a kind is taken in either half.
   */
  kind?: ModKind;
  /** The group of a perk: a loadout takes one perk of a group at most. One without a group stands in nobody's way. */
  group?: PerkGroup;
  /** What a mutation adds to the score of every night, in percent (`scoreBonusPct`). */
  scorePct?: number;
  /**
   * Not for a land of the march: there the king does not fall and nothing is built, and the modifier
   * would raise the score for nothing. Such a land does not offer it and a battle there refuses it.
   */
  notOnMarch?: true;
  /**
   * The perk's form on a land of the march: there this modifier is in force in the perk's place —
   * its flags, rules and handlers, and none of the perk's own. For a perk whose own form has nothing
   * to act on where nobody strikes a building and there are no walls. It keeps no state of its own.
   */
  march?: ModDef;
  flags?: readonly FlagKey[];
  stats?: readonly StatRule[];
  records?: readonly RecordRule[];
  /** Called before a building loses health. Returns the amount to take; zero or less cancels the hit. */
  beforeBuildingDamage?(ctx: ModCtx, hit: BuildingHit): number;
  /**
   * Called when a hit, after every `beforeBuildingDamage`, would bring a building down. Returning
   * true keeps the building at one point of health.
   */
  beforeBuildingDestroyed?(ctx: ModCtx, hit: BuildingHit): boolean;
  /** Called before a unit loses health. Returns the amount to take; zero or less cancels the hit. */
  beforeUnitDamage?(ctx: ModCtx, hit: UnitHit): number;
  /**
   * Called when a hit, after every `beforeUnitDamage`, would kill a unit. Returning a number keeps the
   * unit alive with that much health (at least 1, at most its full health); false lets it fall.
   */
  beforeUnitDeath?(ctx: ModCtx, hit: UnitHit): number | false;
  /**
   * Returns the night's schedule, changed. Must not change the one it was given, nor the game state:
   * it is also called by day, for the scouts' report.
   */
  transformSchedule?(ctx: ModCtx, schedule: NightSchedule): NightSchedule;
  /** Called when a timer this modifier started runs out. */
  onTimer?(ctx: ModCtx, timer: Timer): void;
  /**
   * The morning: the income is paid, the buildings are not yet mended. The phase is still 'night' and
   * `state.day` is the night just lived through. A building that fell in the night is known by
   * `hp <= 0`. No timer may be started and no unit brought to the field here.
   */
  onMorning?(ctx: ModCtx): void;
  /** Every step of the night, right after the timers. Never by day. */
  onStep?(ctx: ModCtx): void;
  /** A unit fell on this step. It is still in `state.units`, with no health. */
  onUnitDied?(ctx: ModCtx, unit: Readonly<UnitState>, source: DamageSource): void;
  /**
   * The damage of one blow of the attacker at the target, after every lasting change. Returns the new
   * damage. Must not change the state. Called for the blows and shots of the soldiers and of the king
   * and for every hit of the king's ability; never for the enemies' blows nor for the shots of
   * buildings. It is called for every blow: what is cheap to check is checked first.
   */
  liveDamage?(ctx: ModCtx, attacker: Readonly<UnitState>, target: Readonly<UnitState>, damage: number): number;
  /**
   * The modifier's own cell in `GameState.modState`, under its id. Only for perks and mutations.
   * `isValid` guards the value read back from a save.
   */
  ownState?: { initial(): Json; isValid(raw: unknown): boolean };
}
