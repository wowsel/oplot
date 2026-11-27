/**
 * Every question whose answer a perk, a mutation or a building variant may change is asked here and
 * nowhere else. Each answer starts from the game data and then goes through the modifiers.
 */
import { CASTLE_SPOT, type BuildingAttackDef, type BuildingKind, type DamageType, type Level, type PerLevel, type SpotDef, type UnitAttackDef, type UnitDef, type VariantDef } from './defs';
import { shotOf, variantOf } from './buildings';
import { activeMods, type ActiveMod } from './mods/active';
import { liveDamageIn } from './mods/events';
import { flag, flagIn, recordIn } from './mods/flags';
import { stat, statIn } from './mods/stats';
import type { BuildingState, GameState, UnitState } from './state';
import { TICKS_PER_SECOND } from './time';
import type { World } from './world';

/** Variants the player may pick for a building of this kind. */
export function allowedVariants(state: GameState, world: World, kind: BuildingKind): readonly VariantDef[] {
  const mods = activeMods(state, world);
  // A land may open a variant by itself, as a perk does; a perk may shut one, whoever opened it.
  return world.content.buildings[kind].variants.filter(
    (v) => (!v.locked || world.land.opens?.includes(v.id) === true || flagIn(mods, `unlock.${v.id}`)) && !flagIn(mods, `lock.${v.id}`),
  );
}

/** The kinds of building a spot takes: its own first, then the others it also takes. */
export function kindsOf(spot: SpotDef): readonly BuildingKind[] {
  return spot.also === undefined ? [spot.kind] : [spot.kind, ...spot.also.filter((k) => k !== spot.kind)];
}

/** A variant on offer at a spot, with the kind of building it makes. */
export interface Offer { kind: BuildingKind; variant: VariantDef }

/**
 * What may be built on a spot in this battle — for the castle's spot, what the castle may become: the
 * allowed variants of every kind the spot takes, its own kind's first. Nothing for a spot the land has not.
 */
export function offersAt(state: GameState, world: World, spotId: string): readonly Offer[] {
  const spot = spotId === CASTLE_SPOT ? undefined : world.spots.get(spotId);
  const kinds: readonly BuildingKind[] = spotId === CASTLE_SPOT ? ['castle'] : spot ? kindsOf(spot) : [];
  return kinds.flatMap((kind) => allowedVariants(state, world, kind).map((variant) => ({ kind, variant })));
}

export function maxHp(state: GameState, world: World, b: BuildingState, mods: readonly ActiveMod[] = activeMods(state, world)): number {
  return Math.round(statIn(mods, 'building.maxHp', world.content.buildings[b.kind].hp[b.level - 1], b));
}

/**
 * Brings buildings to full health. They count as standing while their health is worked out, so that
 * a building's own variant, and the variants of the others in the list, have a say in it.
 */
export function refillHp(state: GameState, world: World, buildings: readonly BuildingState[]): void {
  for (const b of buildings) if (b.hp <= 0) b.hp = 1;
  for (const b of buildings) b.hp = maxHp(state, world, b);
}

/**
 * Whether a building destroyed at night stays a ruin instead of rebuilding in the morning. The castle
 * never does. The switch that ruins every building spares the walls: a wall is there to be broken.
 */
export function staysRuined(state: GameState, world: World, b: Pick<BuildingState, 'kind'>): boolean {
  if (b.kind === 'castle') return false;
  return world.content.buildings[b.kind].ruinsWhenDestroyed || (b.kind !== 'wall' && flag(state, world, 'allBuildingsRuin'));
}

/** Largest stone discount among standing buildings, in percent, never above 100. */
export function stoneDiscountPct(state: GameState, world: World): number {
  return Math.min(100, Math.max(0, stat(state, world, 'stoneDiscountPct', 0)));
}

/** What a building of the kind costs by level: its variant's own costs where it has them. */
function costsOf(world: World, kind: BuildingKind, variantId: string | null | undefined): PerLevel {
  const def = world.content.buildings[kind];
  return (variantId ? def.variants.find((v) => v.id === variantId)?.costs : undefined) ?? def.costs;
}

/**
 * Gold needed to bring a building of this kind to `targetLevel` (1 = build it). A variant may have
 * costs of its own: whoever asks about a building that stands, or about one of a chosen variant,
 * names the variant.
 */
export function price(state: GameState, world: World, kind: BuildingKind, targetLevel: Level, variantId?: string | null): number {
  const def = world.content.buildings[kind];
  const base = costsOf(world, kind, variantId)[targetLevel - 1];
  if (!def.stone || base === 0) return base;
  const pct = stoneDiscountPct(state, world);
  return Math.max(1, Math.ceil((base * (100 - pct)) / 100));
}

/** Undiscounted gold put into the building so far. */
export function invested(world: World, b: Pick<BuildingState, 'kind' | 'level'> & { variantId?: string | null }): number {
  const costs = costsOf(world, b.kind, b.variantId);
  let sum = 0;
  for (let level = 1; level <= b.level; level += 1) sum += costs[level - 1];
  return sum;
}

export function repairCost(state: GameState, world: World, b: BuildingState): number {
  return Math.max(0, Math.ceil(stat(state, world, 'building.repairCost', invested(world, b) / 2, b)));
}

/** What a standing building pays this morning, before its growth moves. Never negative, always whole. */
export function incomeOf(state: GameState, world: World, b: BuildingState): number {
  return Math.max(0, Math.round(stat(state, world, 'building.income', ownIncome(world, b), b)));
}

/** The share of its income, in percent from 0 to 100, that a building which fell in the night pays in the morning. Nothing without modifiers. */
export function fallenIncomePct(state: GameState, world: World, b: BuildingState): number {
  return Math.min(100, Math.max(0, stat(state, world, 'building.fallenIncomePct', 0, b)));
}

function ownIncome(world: World, b: BuildingState): number {
  if (b.kind === 'castle') return world.content.economy.castleIncome[b.level - 1];
  const income = variantOf(world, b)?.income;
  if (!income) return 0;
  if (income.type === 'flat') return income.perLevel[b.level - 1];
  return Math.min(income.start + b.growth, income.capPerLevel[b.level - 1]) + (income.bonusPerLevel?.[b.level - 1] ?? 0);
}

/**
 * Growth of a growth-type income after one more morning: as many steps as the building has levels, so
 * that a raised granary climbs to its new cap in the mornings that are left and not one coin a
 * morning whatever its level. It stops one step past the cap of the current level: a granary that sat
 * at its cap goes on from there after an upgrade instead of jumping ahead.
 */
export function nextGrowth(_state: GameState, world: World, b: BuildingState): number {
  const income = variantOf(world, b)?.income;
  if (income?.type !== 'growth') return b.growth;
  return Math.min(b.growth + b.level, income.capPerLevel[b.level - 1] - income.start + 1);
}

/**
 * The shot a building makes, or null for one that does not shoot. The variant's own shot grows with
 * the building's level; one that a modifier puts in its place is taken as written. Whoever asks about
 * many buildings on one step passes the list of modifiers in force.
 */
export function buildingAttack(
  state: GameState, world: World, b: BuildingState, mods: readonly ActiveMod[] = activeMods(state, world),
): BuildingAttackDef | null {
  const own = shotOf(world, b);
  const grown = own ? { ...own, damage: own.damage * world.content.combat.shotDamageByLevel[b.level - 1] } : null;
  const attack = recordIn(mods, 'building.attack', grown, b);
  if (!attack) return null;
  return { ...attack, damage: Math.max(0, statIn(mods, 'building.damage', attack.damage, b)) };
}

/**
 * The aura of a building after the modifiers, or null for one without. The burning goes through the
 * `building.damage` rules, as a shot does.
 */
export function buildingAura(
  state: GameState, world: World, b: BuildingState, mods: readonly ActiveMod[] = activeMods(state, world),
): { radius: number; slowMul: number; dps: number; damageType: DamageType; lingerTicks: number; burnAtMost?: number; slowSpares?: readonly string[]; tarTicks?: number; exposePct?: number } | null {
  const own = variantOf(world, b)?.aura;
  if (!own) return null;
  // On a land of the march the aura has the form written for it, where it has one.
  const aura = world.land.march && own.march ? { ...own, ...own.march } : own;
  const dps = aura.burnDps ? Math.max(0, statIn(mods, 'building.damage', aura.burnDps[b.level - 1], b)) : 0;
  const slow = aura.slowMul ?? 1;
  const expose = aura.exposePct?.[b.level - 1] ?? 0;
  return {
    radius: aura.radius, slowMul: typeof slow === 'number' ? slow : slow[b.level - 1], dps, damageType: aura.damageType, lingerTicks: Math.max(1, Math.round(aura.lingerSec * TICKS_PER_SECOND)),
    ...(aura.burnAtMost !== undefined ? { burnAtMost: aura.burnAtMost } : {}), ...(aura.slowSpares !== undefined ? { slowSpares: aura.slowSpares } : {}),
    // Covered in tar: by an aura that says for how long, or by one that only exposes — for its linger.
    ...(aura.tarSec !== undefined || expose > 0 ? { tarTicks: Math.max(1, Math.round((aura.tarSec ?? aura.lingerSec) * TICKS_PER_SECOND)) } : {}),
    ...(expose > 0 ? { exposePct: expose } : {}),
  };
}

/**
 * Health, speed and damage of a unit of this kind as it enters the field. `attack` is given when a
 * modifier may have put another weapon in place of the unit's own.
 */
export function unitStats(
  state: GameState, world: World, def: UnitDef, attack: UnitAttackDef = def.attack, mods: readonly ActiveMod[] = activeMods(state, world),
): { maxHp: number; speed: number; damage: number } {
  const subject = { unit: def.id, side: def.side };
  return {
    maxHp: Math.max(1, Math.round(statIn(mods, 'unit.maxHp', def.hp, subject))),
    speed: Math.max(0, statIn(mods, 'unit.speed', def.speed, subject)),
    damage: Math.max(0, statIn(mods, 'unit.damage', attack.damage, subject)),
  };
}

/**
 * The damage of one blow or shot of a unit at a target: the unit's damage, times what its weapon
 * has against units of the target's sort, and then what the modifiers make of it where the two stand
 * (`liveDamage`). For a shot it is worked out as the shot is loosed. The soldiers and the king strike
 * through here; the enemies and the buildings do not.
 */
export function blowDamage(
  state: GameState, world: World, attacker: UnitState, attack: UnitAttackDef, target: UnitState, mods: readonly ActiveMod[] = activeMods(state, world),
): number {
  const strong = attack.bonus !== undefined && world.content.units[target.kind].traits?.includes(attack.bonus.trait);
  return liveDamageIn(state, world, mods, attacker, target, attacker.damage * (strong ? attack.bonus!.mul : 1));
}

/**
 * What a blade's blow holds its target with: the share of its speed, for how many steps, and whether
 * the blow turns it on the striker. Null when the weapon holds nothing.
 */
export function blowHold(
  _state: GameState, world: World, _attacker: UnitState, attack: UnitAttackDef, target: UnitState, _mods?: readonly ActiveMod[],
): { mul: number; ticks: number; draws: boolean } | null {
  const hold = attack.hold;
  if (!hold) return null;
  const marked = hold.against !== undefined && world.content.units[target.kind].traits?.includes(hold.against.trait) === true;
  return { mul: marked ? hold.against!.slowMul : hold.slowMul, ticks: Math.max(1, Math.round(hold.sec * TICKS_PER_SECOND)), draws: hold.draws === true };
}

/** The squad a barracks keeps: who its soldiers are, how many, and their numbers at its level. Null for a building without one. */
export function squadOf(
  state: GameState, world: World, b: BuildingState, mods?: readonly ActiveMod[],
): { unit: UnitDef; size: number; maxHp: number; speed: number; damage: number } | null {
  const squad = variantOf(world, b)?.squad;
  if (!squad) return null;
  const unit = world.content.units[squad.unit];
  const mul = world.content.combat.squadLevelMul[b.level - 1];
  const hp = squad.hpByLevel?.[b.level - 1] ?? unit.hp * mul;
  const stats = unitStats(state, world, { ...unit, hp }, { ...unit.attack, damage: unit.attack.damage * mul }, mods);
  return { unit, size: squad.sizeByLevel?.[b.level - 1] ?? squad.size + b.level - 1, ...stats };
}

/** Steps a fallen king is away, or null when he does not return before the morning. */
export function kingRespawnTicks(state: GameState, world: World): number | null {
  const king = world.content.king;
  if (!king || flag(state, world, 'kingStaysFallen')) return null;
  // The falls of this night add to the wait after the modifiers have had their say: a perk that
  // caps the wait caps the first one, not the growth.
  const grown = stat(state, world, 'king.respawnSec', king.respawnSec) + (king.respawnGrowSec ?? 0) * state.king.fallsTonight;
  return Math.max(1, Math.round(Math.min(grown, king.respawnMaxSec ?? Infinity) * TICKS_PER_SECOND));
}

/** Gold a battle starts with. */
export function startGold(state: GameState, world: World): number {
  return Math.max(0, Math.floor(stat(state, world, 'startGold', world.content.economy.startGold)));
}

/** Simulation steps a day lasts, or null when the day lasts until the player starts the night. */
export function dayLimit(state: GameState, world: World): number | null {
  const ticks = Math.round(stat(state, world, 'dayLimitTicks', 0));
  return ticks > 0 ? ticks : null;
}
