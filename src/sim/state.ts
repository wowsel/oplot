import type { BuildingKind, DamageType, DrawDef, Level, Side, Vec } from './defs';
import type { Json, Timer } from './mods/types';

export type Phase = 'day' | 'night' | 'won' | 'lost';

export interface BuildingState {
  spotId: string;
  kind: BuildingKind;
  /** The castle has no variant until it reaches level 2. */
  variantId: string | null;
  level: Level;
  hp: number;
  /** A ruin gives nothing and stays so until repaired for gold. */
  ruined: boolean;
  /** Set when the building falls during the current night; cleared in the morning. */
  destroyedTonight: boolean;
  /** Mornings counted by growth-type income (granary); it stops one past the cap of the current level. */
  growth: number;
}

/** What an enemy is doing: walking its lane, going for a target, or walking back to its lane. */
export type EnemyMode = 'lane' | 'chase' | 'return';

/** `stuckBest` before anything was measured. A plain number, so that the state survives JSON. */
export const NOT_MEASURED = 1e9;

/** What an enemy keeps in mind from step to step. */
export interface EnemyMind {
  /** Gate id of the lane the enemy belongs to. */
  lane: string;
  /** How far along the lane the enemy has got. */
  progress: number;
  /** Where across the lane the enemy walks: negative to the right of the middle, positive to the left. */
  offset: number;
  mode: EnemyMode;
  /** The building the enemy is going for or attacking. */
  targetSpot: string | null;
  /** The king or a soldier the enemy is going for or attacking. At most one of the two targets is set. */
  targetUnit: number | null;
  /**
   * The last of the player's units whose blow with a weapon that draws (`HoldDef.draws`) landed on this
   * enemy. A hound turns on that one; raiders and rams do not read it.
   */
  provokedBy: number | null;
  /**
   * Who drew this enemy on himself by a shot (`UnitAttackDef.draws`), and how far it chases him. It
   * leaves whatever it was after for him; the grudge is dropped the moment he cannot be chased.
   */
  drawn?: { by: number; leash: number; firm?: true };
  /** Buildings the enemy got stuck on the way to and will not go for again. */
  givenUp: string[];
  /** The nearest the enemy has been to its goal, and for how many steps it has not got nearer. */
  stuckBest: number;
  stuckTicks: number;
  /** Whether the first remedy, a fresh start from the lane, has been tried. */
  stuckRetried: boolean;
  /** Only one that flies has it: the steps it has spent biting, the steps since it came, and that it leaves the field on this step. */
  raid?: { bitten: number; age: number; leaving?: true };
  /**
   * The holding (plan 32, `pins.ts`): the ids of the soldiers whose hands pin this enemy, one entry a
   * hand — a soldier with two hands on it is there twice. Only a pinned enemy has it; the first is the
   * one it strikes. `pinnedAt` is the step of the night it was pinned on.
   */
  pinnedBy?: number[];
  pinnedAt?: number;
  /** Steps a pinned enemy has gone without reaching the blade that holds it (`pinIdleSec`). */
  pinIdle?: number;
  /** The step of the night until which this enemy, having broken free of a hold, cannot be pinned. */
  pinFreeUntil?: number;
  /** Steps this enemy has stood in a crowd at a building beside its road without a place to strike from (`crowdWaitSec`). */
  crowdWait?: number;
  /** Steps this enemy has struck a building with nobody after it, while the mop-up watches (`mopup.ts`). */
  unanswered?: number;
}

/** What a soldier of a barracks keeps in mind from step to step. */
export interface SoldierMind {
  /** Spot id of the barracks the soldier belongs to. */
  squad: string;
  /** The soldier's place in the squad, from 0. */
  slot: number;
  /** The enemy the soldier is going for or attacking. */
  targetUnit: number | null;
  /** Steps until the soldier may dash again. Only a soldier whose blade has a `charge` ever has it. */
  chargeWait?: number;
  /** Shots loosed and chains cast since the last one that carried the weapon's `sheep`. Only a soldier with such a weapon ever has it; the morning clears it. */
  shots?: number;
  /** The stage of the frenzy, and the steps since the last blow or the last stage lost. Only a soldier whose blade has a `frenzy` and has struck ever has them; the morning clears them. */
  frenzy?: number;
  frenzyIdle?: number;
  /**
   * Where the soldier stands at rest, and the place by the post (`px`, `py`) it was taken for: his own
   * place, or the nearest free one by it when his own was taken. While he has it and is within a
   * body's width of it he does not walk. Only a soldier who has come to rest has it; an enemy to go
   * for, another place by the post and the morning clear it.
   */
  rest?: { x: number; y: number; px: number; py: number };
}

/** What the game keeps about the squad of a barracks besides its soldiers. */
export interface SquadState {
  /** The point the squad holds. While the squad follows the king, the point moves with him. */
  post: Vec;
  mode: SquadMode;
  /**
   * The squad is out after one enemy that works on a building unseen (`mopup.ts`): the enemy's id, and
   * the post the squad left and comes back to. Only by night; never saved.
   */
  sortie?: { unit: number; home: Vec };
  /** The player called the squad off a sortie: it is not sent again this night. */
  stay?: true;
}

/** What a squad was last told: to hold its post, or to follow the king. */
export type SquadMode = 'hold' | 'follow';

/** The king's unit always has this id; enemies are numbered from 1, soldiers have negative ids. */
export const KING_ID = 0;

/** A unit thrown back: it moves by (dx, dy) on every step and cannot act until the effect runs out. */
export interface KnockbackEffect {
  kind: 'knockback';
  ticksLeft: number;
  dx: number;
  dy: number;
}

/** A unit in a rush: it cannot be hurt, and it passes through other units instead of pushing them. */
export interface RushEffect {
  kind: 'rush';
  ticksLeft: number;
}

/** A slowed unit: it walks at the share `mul` of its speed. A unit has no more than one of these. */
export interface SlowEffect {
  kind: 'slow';
  ticksLeft: number;
  mul: number;
}

/** A stunned unit: it cannot choose, walk or strike until the effect runs out. */
export interface StunEffect {
  kind: 'stun';
  ticksLeft: number;
}

/** A soldier in a dash at its enemy: it walks at `speed` cells a second until its blow lands or the dash runs out. */
export interface ChargeEffect {
  kind: 'charge';
  ticksLeft: number;
  speed: number;
}

/** Something that acts on a unit for a while. Burns come with the buildings that cause them. */
/**
 * Damage over a time: the burning of a tar tower, the poison of an infiltrator. A unit has one of each
 * kind at the most — the strongest; it bites twice a second, on the steps the whole night shares.
 */
export interface DotEffect {
  kind: 'burn' | 'poison';
  ticksLeft: number;
  dps: number;
  damageType: DamageType;
  /** Whose kill it is. */
  source: DamageSource;
}

/**
 * An enemy turned into a sheep: it does not strike and walks at the share `mul` of its speed, on top
 * of a slow-down. Its kind, its target and its health stay as they were.
 */
export interface SheepEffect {
  kind: 'sheep';
  ticksLeft: number;
  mul: number;
}

/**
 * One of the player's within the blessing of a living unit that blesses: the normal damage it deals
 * goes through heavy armour as through light. Renewed on every step of the night while it stays
 * within the blessing; it wears off a third of a second after. A unit has no more than one.
 */
export interface BlessedEffect {
  kind: 'blessed';
  ticksLeft: number;
}

/**
 * An enemy covered in tar (`AuraDef.exposePct`): the shots of buildings take `pct` percent more off
 * it. Renewed while it stays in the aura; a unit has no more than one, the greater.
 */
export interface TarredEffect {
  kind: 'tarred';
  ticksLeft: number;
  pct: number;
}

export type UnitEffect = KnockbackEffect | RushEffect | SlowEffect | StunEffect | ChargeEffect | DotEffect | SheepEffect | BlessedEffect | TarredEffect;

/** What the game keeps about the king besides his unit. */
export interface KingState {
  /** Whether the king is on the field. While he is, his unit is in `units` under KING_ID. */
  onField: boolean;
  /** The direction the player holds; no longer than 1. */
  moveX: number;
  moveY: number;
  /** The way the king last moved or struck: a vector of length 1. */
  faceX: number;
  faceY: number;
  /** Steps until the ability is ready again. */
  abilityCooldown: number;
  /** The rush in progress: steps left, the move per step, the damage it deals, and whom it has hit already. */
  dash: { ticksLeft: number; dx: number; dy: number; damage: number; hit: number[] } | null;
  /** Steps until a fallen king returns; null while he is on the field, and when he does not return before the morning. */
  respawnTicks: number | null;
  /** What dealt the blow the king fell to; kept from the blow until his fall is announced. */
  felledBy: DamageSource | null;
  /** How many times he has fallen this night. */
  fallsTonight: number;
  /**
   * A volley asked for by a command and not yet loosed: its damage alone. It is there only between
   * the command and the next step, which looses it in the direction the enemies then stand in.
   */
  volley?: { damage: number };
}

export interface UnitState {
  /** Unique among the units on the field. Enemies are numbered from 1 every night; the king is KING_ID; soldiers have negative ids. */
  id: number;
  kind: string;
  side: Side;
  /** Position in cells. Cell (x, y) spans from (x, y) to (x + 1, y + 1). */
  x: number;
  y: number;
  hp: number;
  /** Fixed when the unit appears, after modifiers. */
  maxHp: number;
  speed: number;
  damage: number;
  /** Steps until the unit may attack again. */
  cooldown: number;
  /** Whether the unit stands at its target and strikes it; the view shows the swing. */
  attacking: boolean;
  effects: UnitEffect[];
  /** Null for a unit that is not an enemy. */
  enemy: EnemyMind | null;
  /** Null for a unit that is not a soldier of a barracks. */
  soldier: SoldierMind | null;
  /**
   * What dealt the blow the unit fell to. Only one that has fallen has it, and the step that fells a
   * unit removes it: a living unit never carries the field.
   */
  felledBy?: DamageSource;
  /** The step one of the player's was last struck on. Kept only where the content has a mending that asks (`HealDef.restSec`). */
  struckTick?: number;
  /** The step one of the player's was last mended on. Kept only where the content has a mending that asks (`HealDef.single`, `perTargetSec`). */
  mendedTick?: number;
}

/** A shot in the air. It follows the enemy it was aimed at and lands where that enemy is, or was last seen. */
export interface ProjectileState {
  /** Unique among the shots of one night. */
  id: number;
  /** Who shot: the hits are credited to it. */
  source: DamageSource;
  x: number;
  y: number;
  targetId: number;
  /** Where the target was last seen. */
  toX: number;
  toY: number;
  /** Cells per step. */
  speed: number;
  damage: number;
  damageType: DamageType;
  /** Radius of the damage around the landing point; zero for a shot that hits its target alone. */
  splash: number;
  /** The shot turns those it hurts on the one who loosed it. */
  draws?: DrawDef;
  /** The shot turns the one it was aimed at into a sheep, if it lands on it alive and in light armour. */
  sheep?: { ticks: number; mul: number };
  /** What the shot looks like, from the weapon's `look`: for the view alone. */
  look?: string;
}

/** One enemy waiting to come through a gate. */
export interface Spawn {
  atTick: number;
  gateId: string;
  enemy: string;
  /** The enemy's place across its lane, in cells to the left of the middle; the middle when not given. */
  offset?: number;
}

/** Who caused damage and how. At most one id is set; none means a cause outside the game, such as a test. */
export interface DamageSource {
  unitId?: number;
  spotId?: string;
  modId?: string;
  via: 'attack' | 'ability' | 'effect';
}

export type GameEvent =
  | { type: 'built'; spotId: string }
  | { type: 'upgraded'; spotId: string; level: Level }
  | { type: 'repaired'; spotId: string }
  | { type: 'buildingDestroyed'; spotId: string; source: DamageSource }
  /** Gold paid in the morning by a building, or given by a modifier, which then names itself. A modifier may also take gold: the amount is then below zero. */
  /** `fallen`: the building fell in the night and pays the share a modifier lets it. */
  | { type: 'income'; spotId: string; amount: number; modId?: string; fallen?: true }
  /** A fallen soldier of a barracks is back on the field before the morning. */
  | { type: 'soldierReturned'; unitId: number; spotId: string; slot: number; x: number; y: number }
  /** A modifier did its thing: for the view. */
  | { type: 'modTriggered'; modId: string; x?: number; y?: number }
  | { type: 'unitSpawned'; unitId: number; kind: string; gateId: string }
  | { type: 'unitAttacked'; unitId: number; spotId: string }
  /** A unit dealt a blow to other units. */
  | { type: 'unitStruck'; unitId: number; targetIds: number[] }
  /** A squad was given an order: what it does now, and where its post is. */
  | { type: 'squadOrdered'; spotId: string; mode: SquadMode; x: number; y: number }
  /** A unit loosed a shot. */
  | { type: 'unitShot'; unitId: number; projectileId: number; targetId: number; look?: string }
  /** A unit cast a chain: no shot flew. The enemies it hit, in the order the chain ran through them; each has its `unitHit` besides. */
  | { type: 'unitChained'; unitId: number; hitIds: number[] }
  | { type: 'buildingShot'; spotId: string; projectileId: number; targetId: number }
  /** A shot came down at (x, y) and hit these units. */
  | { type: 'projectileLanded'; projectileId: number; x: number; y: number; hitIds: number[] }
  | { type: 'abilityUsed'; unitId: number; ability: string; dirX: number; dirY: number }
  | { type: 'kingFell'; source: DamageSource }
  | { type: 'kingReturned' }
  /** A unit lost this much health. */
  | { type: 'unitHit'; unitId: number; amount: number; source: DamageSource }
  /** A unit was given this much health back: what it really gained, never above its full health. */
  | { type: 'unitHealed'; unitId: number; amount: number; source: DamageSource }
  /** An enemy was turned into a sheep for so many steps, and one is itself again. A sheep that dies is not restored. */
  | { type: 'unitSheeped'; unitId: number; ticks: number }
  | { type: 'unitRestored'; unitId: number }
  /** A soldier leapt at an enemy, struck it and is back where it stood: for the view. */
  | { type: 'unitLeapt'; unitId: number; targetId: number; x: number; y: number }
  | { type: 'unitDied'; unitId: number; kind: string; x: number; y: number; source: DamageSource }
  /** An enemy that flies has had its raid and left the field from (x, y): nobody killed it. */
  | { type: 'unitLeft'; unitId: number; kind: string; x: number; y: number }
  /** An enemy was stuck and has been put back on its lane: where it stood and which building it gave up on. */
  | { type: 'unitUnstuck'; unitId: number; x: number; y: number; spotId: string | null }
  | { type: 'nightStarted'; day: number }
  /** `held` is the score before the penalties; `score` is what is left of it, never below zero. */
  | { type: 'nightEnded'; day: number; score: number; held: number; kingFalls: number; fallPenalty: number; buildingsLost: number; buildingPenalty: number }
  | { type: 'dayStarted'; day: number }
  | { type: 'battleEnded'; result: 'won' | 'lost' };

export interface Loadout {
  perks: string[];
  mutations: string[];
}

export interface GameState {
  landId: string;
  /** Seed of the whole battle. */
  seed: number;
  /** Current generator state. Reset from the battle seed and the day every morning and when a night starts. */
  rng: number;
  /** 1-based. Day N is followed by night N. */
  day: number;
  phase: Phase;
  gold: number;
  /** Keyed by spot id; the castle is under CASTLE_SPOT. Read it through buildingAt and buildingsInOrder. */
  buildings: Record<string, BuildingState>;
  /** One entry per survived night. */
  nightScores: number[];
  loadout: Loadout;
  /** Private state of perks and mutations, keyed by their id. */
  modState: Record<string, Json>;
  /** Countdowns started by modifiers during the night. Empty by day; not saved. */
  timers: Timer[];
  /**
   * The holding (plan 32, `pins.ts`): the hands that rest, by the id of the soldier whose they are — the
   * step of the night each may pin again from. Kept here and not on the soldier: one who falls and is
   * brought back has the same id and a new mind. There only while a hand rests; gone by morning; not saved.
   */
  pinRest?: Record<number, number[]>;
  /** Simulation steps left in the day when a mutation limits it; null when the day is unlimited. */
  dayTicksLeft: number | null;
  /** Steps since the day or the night began. Not saved. */
  tick: number;
  /** Everyone on the field, in the order they appeared. Not saved. */
  units: UnitState[];
  nextUnitId: number;
  /** Enemies still to come tonight, soonest first. Not saved. */
  spawns: Spawn[];
  /**
   * Steps by which the early call has pulled tonight's schedule forward so far: an enemy the schedule
   * names for the second `atSec` comes on the step `atSec × 30 − pulledTicks`. Zero by day and when a
   * night begins; not saved.
   */
  pulledTicks: number;
  /** Squads by the spot id of their barracks. Their posts and modes are saved; the soldiers are not. */
  squads: Record<string, SquadState>;
  /** Shots in the air, oldest first. Empty by day; not saved. */
  projectiles: ProjectileState[];
  nextProjectileId: number;
  /** Steps until a building may shoot again, by spot id. Empty by day; not saved. */
  reload: Record<string, number>;
  /** Not saved: a loaded battle finds the king at his starting point. */
  king: KingState;
  /** Things that happened since the last drain. Not saved. */
  events: GameEvent[];
}

/** The one place where events are recorded. */
export function emit(state: GameState, event: GameEvent): void {
  state.events.push(event);
}

/** Returns the pending events and clears the list. */
export function drainEvents(state: GameState): GameEvent[] {
  const out = state.events;
  state.events = [];
  return out;
}
