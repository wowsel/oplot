/** Definition types: the shape of game data. Data itself lives in src/content. */
import type { ModDef, NightSchedule } from './mods/types';

export type BuildingKind = 'castle' | 'mill' | 'mine' | 'archers' | 'infantry' | 'tower' | 'wall';
export type Level = 1 | 2 | 3;
export type PerLevel = readonly [number, number, number];

export interface Vec {
  x: number;
  y: number;
}

/** A block of cells: `x`, `y` is its top-left cell. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type IncomeDef =
  /** The same amount every morning. */
  | { type: 'flat'; perLevel: PerLevel }
  /**
   * `start` on the first morning, more each following morning, never above the cap. `bonusPerLevel`
   * is paid on top of the growing part, beyond the cap.
   */
  | { type: 'growth'; start: number; capPerLevel: PerLevel; bonusPerLevel?: PerLevel };

/** A shot a building makes: a thing that flies after the enemy it was aimed at. */
export interface BuildingAttackDef {
  damage: number;
  damageType: DamageType;
  intervalSec: number;
  /** From the nearest point of the building to the target's edge, in cells. */
  range: number;
  /** Enemies whose centre is nearer to the building's centre than this are not shot at. */
  minRange?: number;
  /** How many enemies one volley is aimed at, one shot each; 1 when omitted. */
  targets?: number;
  /** Every enemy whose middle is within this many cells of where the shot lands is hit, not only the one aimed at. */
  splash?: number;
  /** How fast the shot flies, in cells per second. */
  speed: number;
  /** Whom the building shoots before others in its range, after what flies: the first rule that fits. */
  prefer?: readonly PreferRule[];
  /** A shot along the ground: it is not aimed at what flies, and where it lands it spares what flies. */
  ground?: true;
  /**
   * Stones of fire (plan 33, the owner's word): every enemy the shot hits that is covered in tar
   * (`AuraDef.tarSec`) catches fire — a burning of so much a second, by the building's level (0: a
   * plain stone), for `sec` seconds, renewed and not added up, the building's kill. One not covered in
   * tar takes the shot as ever. With `spread`, the fire goes on from each one alight to every tarred
   * enemy within that many cells of it, and from those on.
   */
  ignite?: { dps: PerLevel; sec: number; damageType: DamageType; spread?: number };
  /** The shot's form on a land of the march (`LandDef.march`): these fields take the place of the ones above there, the rest stay. */
  march?: Partial<Omit<BuildingAttackDef, 'march'>>;
}

export interface VariantDef {
  id: string;
  income?: IncomeDef;
  /** What a building of this variant costs by level, in place of its kind's `costs`. */
  costs?: PerLevel;
  /** The soldiers a barracks of this variant keeps: which, and how many at level 1. One more with every level. */
  squad?: {
    unit: string;
    size: number;
    /** The health of a soldier by the barracks' level, in place of the unit's health times `CombatDef.squadLevelMul`. */
    hpByLevel?: PerLevel;
    /** How many soldiers at each level, in place of «`size` and one more with every level». */
    sizeByLevel?: PerLevel;
    /** What the squad does until it is ordered otherwise; 'hold' when not given. */
    mode?: 'hold' | 'follow';
  };
  /** What the building does to the enemies near it, in place of a shot. */
  aura?: AuraDef;
  /** The variant's shot at level 1; the damage grows with the level by `CombatDef.shotDamageByLevel`. */
  attack?: BuildingAttackDef;
  /** What the variant changes besides its own income, in force while the building stands. */
  mod?: ModDef;
  /**
   * A locked variant is on offer only while a modifier turns on the flag `unlock.<id>`. Any variant,
   * locked or not, is off the offer while a modifier turns on the flag `lock.<id>`.
   */
  locked?: boolean;
}

/** A building that slows and burns the enemies around it. */
export interface AuraDef {
  /** From the building's walls to the enemy's edge, in cells — as a tower's range. */
  radius: number;
  /** The enemies inside walk at this share of their speed: one number, or one for each level of the building. */
  slowMul?: number | PerLevel;
  /**
   * The enemies inside, and for `lingerSec` after, take this many percent more from the shots of
   * buildings (not from the burning, a perk, a soldier or the king), by the building's level. Two
   * such do not add up: the greater is the one that counts.
   */
  exposePct?: PerLevel;
  /**
   * The aura covers the enemies inside in tar (the `tarred` effect) for this many seconds after they
   * have left it — what a stone of fire sets alight (`BuildingAttackDef.ignite`). Unset, with no
   * `exposePct`: nobody is covered; with `exposePct` alone, for `lingerSec`.
   */
  tarSec?: number;
  /** Damage a second to every enemy inside, by the building's level. */
  burnDps?: PerLevel;
  damageType: DamageType;
  /** Seconds the effects stay on an enemy that has left the radius. */
  lingerSec: number;
  /** The building burns no more than this many of those inside at a time, the nearest to its walls first; the slowing is on all of them. Without it, everybody inside burns. */
  burnAtMost?: number;
  /** Kinds of enemy the slowing does not take; they burn as the others do. */
  slowSpares?: readonly string[];
  /** The aura's form on a land of the march (`LandDef.march`): these fields take the place of the ones above there, the rest stay. */
  march?: Partial<Omit<AuraDef, 'march'>>;
}

export interface BuildingDef {
  kind: BuildingKind;
  /** Price to build level 1, then to upgrade to level 2 and to level 3. */
  costs: PerLevel;
  hp: PerLevel;
  /** Hounds hunt economic buildings; a destroyed one pays nothing that morning. */
  economic: boolean;
  /** Stone buildings get the quarry discount. */
  stone: boolean;
  /** A destroyed building of this kind stays a ruin until repaired for gold instead of rebuilding in the morning. A modifier may make every kind do so. */
  ruinsWhenDestroyed: boolean;
  variants: readonly VariantDef[];
}

export type Side = 'ally' | 'enemy';
export type Armor = 'light' | 'heavy' | 'structure';
export type DamageType = 'normal' | 'piercing' | 'siege';

/**
 * How an enemy picks what to attack.
 * - raider: keeps to its lane and attacks buildings near it.
 * - hound: leaves the lane for a mill or a mine nearby; ignores every other building but walls.
 * - ram: like a raider, and never looks at people.
 * - flyer: flies along its lane over everybody and everything but a wall too high for it; bites the farms
 *   it passes, the wall that stops it, and the castle; never people. Only what shoots can hit it.
 */
export type Behaviour = 'raider' | 'hound' | 'ram' | 'flyer';

/** What sets a unit apart for those who fight it. */
export type Trait = 'fast' | 'siege';

export interface UnitAttackDef {
  damage: number;
  damageType: DamageType;
  intervalSec: number;
  /** From the unit's centre to the nearest point of the target, in cells. */
  range: number;
  /** A blow on a person also hits everyone of that side within this many cells of the one struck. */
  area?: number;
  /** A swing this many degrees wide: everyone within range inside it is hit, not just the nearest. */
  arcDeg?: number;
  /** A swing hits at most this many, the nearest first; everyone in it when not given. */
  maxTargets?: number;
  /** A shot instead of a blow: the unit looses a projectile that flies this many cells a second. */
  projectileSpeed?: number;
  /** A shot that lands hits every enemy whose middle is within this many cells of the place, not only the one aimed at. A shot only. */
  splash?: number;
  /** Some shots of this weapon turn the one they were aimed at into a sheep for a while. A shot only. */
  sheep?: SheepDef;
  /**
   * A second way to strike, for a crowd: when at least `atLeast` living enemies are within the weapon's
   * range as the unit strikes, it casts a chain in place of its shot. A shot only.
   */
  chain?: ChainDef;
  /** A shooter with this picks, when it has nobody, the enemy within range with the most health — the nearest of equals — and not the nearest. */
  aim?: 'most-health';
  /** What the weapon's shot looks like, for the view: carried by the shot and by the event of its loosing. The simulation does not read it. */
  look?: string;
  /**
   * The weapon mends instead of hurting: once an interval the unit gives `damage` health to the most
   * hurt of the player's people within `range` cells of itself. It never goes for an enemy.
   */
  heal?: HealDef;
  /**
   * A blessing: while the unit lives, the player's soldiers and the king within this many cells of it
   * are `blessed` — their normal damage goes through heavy armour as through light. Those who bless or
   * mend themselves are not blessed. One blessing is as good as many. With `only: 'blades'` it is on
   * the soldiers who strike hand to hand and on nobody else: not on those who shoot, not on the king.
   * How much of a blessed blow gets through is `CombatDef.blessedHeavy`.
   */
  bless?: { range: number; only?: 'blades' };
  /** The damage is multiplied against units with this trait. */
  bonus?: { trait: Trait; mul: number };
  /** A blow of this weapon holds the one it lands on. A blow only: a weapon with `projectileSpeed` has none. */
  hold?: HoldDef;
  /**
   * A leap in place of a walk: the soldier stays at its place and, once an interval, leaps at an enemy
   * within the weapon's range of its squad's post and of where it stands — the one with the most health first, but one that
   * no comrade of its squad is on and that is not poisoned before the others — strikes it and is back
   * at its place on the same step. A standing wall does not stop the leap.
   */
  leap?: LeapDef;
  /** A shot of this weapon slows the shooter's own walking for a moment: stand and shoot, or run. A shot only. */
  recoil?: { slowMul: number; sec: number };
  /**
   * A shot or a blow of this weapon that lands turns the one it hurt on the one who dealt it. (A blade
   * turns a hound through its `hold`; this is for those who look at people by themselves.)
   */
  draws?: DrawDef;
  /** A blade that strikes the faster the longer it strikes. A blade only. */
  frenzy?: FrenzyDef;
  /** Whom the unit goes for before others: the first rule that fits an enemy in its reach. */
  prefer?: readonly PreferRule[];
  /** A soldier with this blade dashes at an enemy that is not yet in its reach. A blade only. */
  charge?: ChargeDef;
}

/**
 * A shot that turns its target into a sheep: an enemy in light armour, for `sec` seconds. A sheep does
 * not strike and walks at the share `speedMul` of its speed; it keeps its target, its health and
 * whatever else acts on it, and is hurt as before. Every `every`-th shot of a soldier carries it; the
 * one that is due is kept back while the target would not be turned, and plain shots go on meanwhile.
 */
export interface SheepDef {
  every: number;
  sec: number;
  speedMul: number;
}

/** An enemy with the trait, or in the armour. Never an enemy's id. */
export type PreferRule = { trait: Trait } | { armor: Exclude<Armor, 'structure'> };

/** A dash at an enemy: fast walking by the soldier's usual ways, not a leap. */
export interface ChargeDef {
  /** The soldier dashes at an enemy within this many cells of itself (and within its squad's leash). */
  range: number;
  /** Cells a second while it dashes. */
  speed: number;
  /** The blow that ends the dash stuns the one struck for this long. */
  stunSec: number;
  /** Seconds from the start of one dash of a soldier to its next. */
  cooldownSec: number;
}

/** What a leaping blow leaves on the one struck. */
export interface LeapDef {
  /** Damage a second for so many seconds; it does not add up with another poison — the stronger stays, an equal one is renewed. */
  poison?: { dps: number; sec: number; damageType: DamageType };
}

/**
 * A chain: no shot flies. It hits the enemy nearest to the unit, then leaps to the nearest enemy not
 * yet hit within `jump` cells of the last one, and so on, `targets` in all at the most; `damage` to
 * each, of the weapon's own type, grown with the squad's level as the weapon's damage is. A leap may
 * end beyond the weapon's range. The weapon's `sheep`, when due, falls on the first one hit.
 */
export interface ChainDef {
  atLeast: number;
  damage: number;
  jump: number;
  targets: number;
}

/**
 * A frenzy: every blow of the blade puts the soldier one stage up, to `max`; at each stage the wait for
 * the next blow is `stepPct` per cent of the weapon's interval shorter. A second of `decaySec` without
 * a blow takes one stage off, and the next such second another.
 */
export interface FrenzyDef {
  stepPct: number;
  max: number;
  decaySec: number;
}

/** Whom a shot or a blow turns on the one who dealt it, and how far they chase. */
export interface DrawDef {
  /** Enemies of these behaviours are drawn; the others go on as they were. */
  behaviours: readonly Behaviour[];
  /** The one drawn chases the shooter while within this many cells of him, and the way to him is short enough for any chase. */
  leash: number;
  /** The one drawn is not taken off by those who taunt: without this a taunt near it comes first. */
  overTaunt?: true;
}

/** What a blow does to the one struck besides the damage. */
export interface HoldDef {
  /** The one struck walks at this share of its speed for `sec` seconds. More than 0 and no more than 1. */
  slowMul: number;
  sec: number;
  /** Another share against units with the trait. */
  against?: { trait: Trait; slowMul: number };
  /** An enemy that does not look at people by itself (a hound) turns on the one who struck it. */
  draws?: true;
}

/** A rush in a straight line that hits and throws back everyone on the way. */
export interface DashDef {
  kind: 'dash';
  /** Cells covered, and the seconds it takes. */
  distance: number;
  durationSec: number;
  damage: number;
  /** The damage by the castle's level 1, 2 and 3, in place of `damage`: the rush grows with the castle. */
  damageByLevel?: PerLevel;
  damageType: DamageType;
  /** Enemies within this many cells of the king's path are hit. */
  width: number;
  /** The rush hits at most this many, those it meets first; everyone on the way when not given. */
  maxTargets?: number;
  /** How far the hit are thrown, and for how long they cannot act. */
  knockback: number;
  knockbackSec: number;
  cooldownSec: number;
}

/** A volley: at once, at everyone in a cone before the king. It does not make him untouchable and does not move him. */
export interface VolleyDef {
  kind: 'volley';
  /** From the king's middle to the edge of a target, in cells. */
  range: number;
  arcDeg: number;
  damage: number;
  /** The damage by the castle's level in place of `damage`, as with the rush. */
  damageByLevel?: PerLevel;
  damageType: DamageType;
  /** The nearest first; everyone in the cone when not given. */
  maxTargets?: number;
  cooldownSec: number;
}

/** What the king can do on command. */
export type AbilityDef = DashDef | VolleyDef;

export interface KingDef {
  /** The king's entry among the units; his weapon is that unit's attack. */
  unit: string;
  ability: AbilityDef;
  /** Seconds a fallen king is away. */
  respawnSec: number;
  /** Seconds added to that for every fall of the same night before this one, after whatever a modifier makes of the wait. */
  respawnGrowSec?: number;
  /** The wait never grows beyond this. */
  respawnMaxSec?: number;
}

export interface UnitDef {
  id: string;
  side: Side;
  hp: number;
  armor: Exclude<Armor, 'structure'>;
  /** Cells per second. */
  speed: number;
  /** Units push each other apart as circles of this radius, in cells. */
  radius: number;
  attack: UnitAttackDef;
  /** How an enemy picks what to attack. Enemies have it; the player's units do not. */
  behaviour?: Behaviour;
  /** The kind this one is made from: its picture is taken from that one. The name is its own. The simulation does not read the field. */
  base?: string;
  traits?: readonly Trait[];
  /** Raiders within this many cells of the unit go for it before anyone else. */
  taunt?: number;
  /** The raid of one that flies: only a unit of the behaviour `flyer` has it, and each of them must. */
  raid?: RaidDef;
  /** The holding (plan 32): how many enemies' worth of hands a soldier of this kind pins with on a land that has `pinning`. Blades only; unset, none. */
  pins?: number;
  /** The holding: how many hands it takes to pin an enemy of this kind. Unset, one. One that flies is never pinned. */
  pinCost?: number;
  /** The holding: the kinds of soldiers whose hands pin an enemy of this kind. Unset, any that has hands. */
  pinOnlyBy?: readonly string[];
  /** The holding: the gap to a blade at which an enemy of this kind is pinned. Unset, its own reach; 0 — only when it has run into him. */
  pinReach?: number;
}

/**
 * How long one that flies stays. It bites — whatever it bites, one building after another — for
 * `biteSec` in all and then leaves the field: nobody has killed it. It leaves `maxSec` after it came
 * whatever it did: a night with nobody to shoot it down still ends. A standing wall of a level above
 * `overWalls` on its lane stops it; a lower one, and a fallen one, it flies over.
 */
export interface RaidDef {
  biteSec: number;
  maxSec: number;
  overWalls: number;
}

/**
 * The mending of a weapon that mends. The three optional fields narrow whom it may fall on; without
 * them it falls on the most hurt, however many mend him at once and whatever is striking him.
 */
export interface HealDef {
  range: number;
  /** A man is mended by one such unit on a step and no more: the others take the next most hurt. */
  single?: boolean;
  /** One struck within this many seconds is not mended: the mending restores a line between blows, not under them. */
  restSec?: number;
  /** One mended is not mended again for this many seconds, whoever mends. */
  perTargetSec?: number;
}

export interface CombatDef {
  /** Share of the damage that gets through, by damage type and by what is hit. */
  damageTable: Readonly<Record<DamageType, Readonly<Record<Armor, number>>>>;
  /**
   * The share of a blessed striker's normal damage that gets through heavy armour. Without it the
   * blessing takes heavy armour for light: the table's share for light.
   */
  blessedHeavy?: number;
  /** Enemies walk within this many cells to either side of the middle of their lane. */
  laneScatter: number;
  /** Seconds between two rows of one group coming through a gate. */
  spawnGapSec: number;
  /** Enemies of a group come through a gate this many abreast; one by one through a gate too narrow for that. */
  packRow: number;
  /** Cells between two neighbours in a row, and how far an enemy's place may be off its place in the row. */
  packSpread: number;
  packJitter: number;
  /** A raider goes for the king or a soldier within this many cells of it... */
  peopleSense: number;
  /** ...and lets go of one that has got further away than this. */
  peopleLeash: number;
  /** A person is within an enemy's reach when the way to them is no longer than this. Less than the cost of a wall: someone behind a standing wall is not. */
  peoplePathMax: number;
  /** Raiders and rams attack buildings whose centre is within this many cells of their lane. */
  buildingReach: number;
  /** A raider or a ram turns on such a building when it is this close to it, measured along the lane. */
  levelWith: number;
  /** A hound turns to a mill or a mine once it is within this many cells of it. */
  houndSense: number;
  /** An enemy within this many cells of its lane's wall or of the lane's end goes for the wall or the castle. */
  engageAhead: number;
  /** What it costs an enemy to plan a way through a standing wall, in cells of open ground. */
  wallPathCost: number;
  /** An enemy that neither gets nearer to its goal nor attacks for this long is helped out. */
  stuckSec: number;
  /** Enemies this close to their target, beyond their reach, or this close to a comrade who strikes, are a crowd waiting its turn, not stuck. */
  crowdDepth: number;
  /**
   * How long, in seconds, an enemy waits its turn in a crowd at a building beside its road — anything but
   * the wall of its lane and the castle — before it leaves that building to those who are at it and goes
   * on. Unset: it waits as long as somebody strikes.
   */
  crowdWaitSec?: number;
  /** The holding (plan 32, `pins.ts`): seconds a hand rests after it has let an enemy go — fallen, freed or broken free — before it pins again. Unset: no rest. */
  pinRestSec?: number;
  /** The holding: the longest an enemy stays pinned, in seconds; then it breaks free of every hand on it. Unset: no limit. */
  pinMaxSec?: number;
  /** The holding: a pinned enemy that has not reached the blade that holds it for this many seconds breaks free as by `pinMaxSec`. Unset: it waits out its hold. */
  pinIdleSec?: number;
  /** The holding: seconds an enemy that broke free by `pinMaxSec` cannot be pinned. Unset: it can at once. */
  pinFreeSec?: number;
  /** Soldiers of a barracks have this many times their health and damage at levels 1, 2 and 3. */
  squadLevelMul: PerLevel;
  /** A soldier with a blade goes for an enemy within this many cells of it... */
  soldierSense: number;
  /** ...as long as that enemy is within this many cells of the squad's post. */
  soldierLeash: number;
  /**
   * On a land that has `pinning`, a squad told to hold: its blade steps no further than this many cells
   * from the post, and takes only an enemy he can strike from within that. Unset, and on the other
   * lands: `soldierLeash`. (On the lands with walls every squad at home is one that holds, and the short
   * leash moved their rows by twenty points of a hundred: it is the holding's own.)
   */
  holdLeash?: number;
  /** Cells between two soldiers standing at their post. */
  squadSpacing: number;
  /** For a blade with `prefer`, an enemy it prefers counts as this many cells nearer; not at all when not given. */
  preferNearer?: number;
  /** A soldier of a squad that follows the king takes on an enemy this near to itself, however far the king has gone. */
  followGuard: number;
  /** A soldier with a blade goes for an enemy only when the way to it is no longer than this. */
  soldierPathMax: number;
  /** How firmly the player's units push each other apart, from 0 (not at all) to 1 (as enemies do): low enough for one to walk through the others. */
  allyPush: number;
  /** A building's own shot does this many times its damage at levels 1, 2 and 3. */
  shotDamageByLevel: PerLevel;
  /** No more than this many shots are in the air at once: a building that would add one waits. */
  maxProjectiles: number;
  /** A night's schedule may hold at most this many enemies, and its last group comes no later than this. */
  maxNightEnemies: number;
  maxNightSec: number;
  /**
   * The early call: when nobody of the enemy is alive on the field and the next of them is due later
   * than this many seconds from now, the rest of the night's schedule is pulled forward so that the
   * next comes in exactly this many seconds. A player who clears a surge quickly does not stand idle;
   * a slow one sees the surges at their scheduled times at the latest. Absent: the rule is off.
   */
  earlyCallSec?: number;
}

export interface EconomyDef {
  startGold: number;
  castleIncome: PerLevel;
  nights: number;
  /** Score for surviving a night, plus up to `nightScoreCastle` for the castle's remaining health. */
  nightScoreBase: number;
  nightScoreCastle: number;
  /** Taken off a night's score for each fall of the king that night... */
  nightScoreKingFall: number;
  /** ...and for each building, walls apart, destroyed that night. */
  nightScoreBuildingLost: number;
  /**
   * The most perks and the most mutations a loadout may hold; no limit where none is given. The perks
   * of the game are held by their groups instead: one of a group at most.
   */
  loadoutLimits?: { perks?: number; mutations: number };
  /**
   * The loadout a battle is offered with. The simulation never puts it in by itself: `createGame`
   * without a loadout means the empty one, and whoever starts the battle passes this one.
   */
  defaultLoadout?: { perks: readonly string[]; mutations: readonly string[] };
}

export interface SpotDef {
  id: string;
  kind: Exclude<BuildingKind, 'castle'>;
  /**
   * Other kinds of building the spot takes besides its own (plan 32): a barracks spot that takes both
   * infantry and archery. What is built is of the kind its variant belongs to. A land may give it to
   * any spot; none has it unless said.
   */
  also?: readonly Exclude<BuildingKind, 'castle'>[];
  /** Top-left cell of the footprint. */
  x: number;
  y: number;
  /** Footprint size in cells; 1 when omitted. */
  w?: number;
  h?: number;
}

export interface GateDef {
  id: string;
  x: number;
  y: number;
  /** The first night on which enemies come through this gate. The wave schedule of a later plan must agree with it. */
  firstNight: number;
}

export interface LaneDef {
  gateId: string;
  /** Polyline in cell units, from the gate to the castle. Cell (x, y) has its centre at (x + 0.5, y + 0.5). */
  points: readonly Vec[];
  /** The wall that stands across this lane. A lane of a land of the march has none. */
  wallSpotId?: string;
  /**
   * The way of those that fly through this gate, when it is not the road: a polyline from the gate to
   * the castle, as `points`. Without it they fly over the road.
   */
  flight?: readonly Vec[];
}

/**
 * A land's own strength (plan 34): values laid over the game's data where the land's world is made
 * (`landContent` in tune.ts). Values, not multipliers. Only what a battle reads through its world may
 * be named: not the number of nights, the score of a night, the limits of a loadout or the default
 * one, no modifier, and not the king's unit — those are read without a world.
 *
 * The enemies' side needs little of it: a land owns its nights, and `LandDef.enemyHp` is applied last,
 * after every modifier. On a land of the march a variant's `march` form is laid over the variant after
 * the tune: a tune there writes inside `march`, or what it wrote is hidden.
 */
export interface LandTune {
  economy?: Partial<Pick<EconomyDef, 'startGold' | 'castleIncome'>>;
  combat?: Partial<Pick<CombatDef, 'pinRestSec' | 'pinMaxSec' | 'pinFreeSec' | 'pinIdleSec' | 'soldierLeash' | 'holdLeash' | 'soldierSense' | 'shotDamageByLevel' | 'squadLevelMul'>>;
  /** Units by id, the enemies' and the player's: the fields named take the place of the unit's own. */
  units?: Readonly<Record<string, Partial<Omit<UnitDef, 'id' | 'side'>>>>;
  /** Buildings by kind: prices and health by level, and variants by id — a variant has prices and a squad's health of its own. */
  buildings?: Readonly<Partial<Record<BuildingKind, {
    costs?: PerLevel;
    hp?: PerLevel;
    variants?: Readonly<Record<string, Partial<Omit<VariantDef, 'id' | 'mod'>>>>;
  }>>>;
}

export interface LandDef {
  id: string;
  width: number;
  height: number;
  /** One string per row. '.' grass, '=' road, '#' impassable, '~' water. */
  cells: readonly string[];
  castle: Rect;
  spots: readonly SpotDef[];
  gates: readonly GateDef[];
  lanes: readonly LaneDef[];
  /** Where the king stands when a battle begins and where he returns after a fall. */
  kingStart: Vec;
  /** What comes each night: entry 0 is night 1. */
  nights: readonly NightSchedule[];
  /**
   * A land of the march: an enemy of any kind walks its lane to the castle and strikes the castle
   * alone. It goes for nobody and for no building, is turned by no blow, shot or taunt, and walks
   * through the player's units instead of pushing against them. Slowing, stunning, burning and
   * throwing back work on it as anywhere.
   */
  march?: true;
  /**
   * The holding (plan 32, `pins.ts`): on this land an enemy that can strike a blade of a squad at its
   * post is pinned by him. A pinned enemy and a free one do not push each other here, and a blow over
   * an area takes soldiers only, never the king.
   */
  pinning?: true;
  /** Locked variants this land opens by itself, whatever the loadout: ids of variants. */
  opens?: readonly string[];
  /** Perks and mutations that change nothing on this land: ids of modifiers. Whoever offers a loadout says so; none is forbidden. */
  idle?: readonly string[];
  /** Perks that have no say on this land: one named here is in the loadout and changes nothing. */
  perksOff?: readonly string[];
  /**
   * What a mutation adds to the score on this land, in percent, where it is not what the mutation
   * itself says (`ModDef.scorePct`): a mutation that costs little here is worth little here. Read by
   * `mutationScorePct` and by nothing else.
   */
  mutationScore?: Readonly<Record<string, number>>;
  /**
   * The health of the land's enemies by their kind, as a share of their own: an enemy named here comes
   * with that many times its health (after whatever the battle's modifiers make of it). No land of the
   * game had it while levels of difficulty laid it over a land; a land may write it for itself (plan 34).
   */
  enemyHp?: Readonly<Record<string, number>>;
  /** The land's own strength: see `LandTune`. A land in the data of a world has none — it is laid over already. */
  tune?: LandTune;
}

export interface Content {
  economy: EconomyDef;
  buildings: Readonly<Record<BuildingKind, BuildingDef>>;
  lands: Readonly<Record<string, LandDef>>;
  /** Perks and mutations by id. */
  mods: Readonly<Record<string, ModDef>>;
  units: Readonly<Record<string, UnitDef>>;
  combat: CombatDef;
  /** Null in a game without a king: tests use it to watch the enemies alone. */
  king: KingDef | null;
}

/** Whether one of the rules of a `prefer` names an enemy of this kind. */
export const fitsPrefer = (rules: readonly PreferRule[] | undefined, enemy: UnitDef): boolean =>
  rules?.some((rule) => ('trait' in rule ? enemy.traits?.includes(rule.trait) === true : enemy.armor === rule.armor)) === true;

/**
 * Whether a soldier with this weapon keeps behind the blades: one who shoots, or one who mends. Such a
 * squad takes the place behind its house and the rear row of an order, and makes way for the blades.
 */
export const standsBehind = (attack: UnitAttackDef): boolean => attack.projectileSpeed !== undefined || attack.heal !== undefined;

/** The castle is not a build spot; its building is stored under this id. */
export const CASTLE_SPOT = 'castle';
