/**
 * What a card offers and why it may not: plain questions to the rules of the game, kept apart from
 * the markup so that they are tested without a browser.
 */
import {
  CASTLE_SPOT, shotOf, allowedVariants, buildingAt, kindsOf, offersAt, buildingAttack, incomeOf, maxHp, price, squadOf,
  buildingAura, kingAbility, type AbilityDef,
  type BuildingKind, type BuildingState, type GameState, type Level, type VariantDef, type World,
} from '../../sim';
import { STR } from '../strings';
import { UI } from '../strings';

/** Why an offer cannot be taken right now. */
export type Blocked =
  | { why: 'gold'; missing: number }
  | { why: 'castle'; needs: Level }
  | { why: 'max' };

export interface BuildOffer {
  /** The spot's own kind. */
  kind: BuildingKind;
  /** Every kind the spot takes, its own first; and the kind each variant on offer makes. */
  takes: readonly BuildingKind[];
  kinds: Record<string, BuildingKind>;
  cost: number;
  variants: readonly VariantDef[];
  blocked: Blocked | null;
  /** Price and what stands in the way, per variant id. */
  costs: Record<string, number>;
  blockedBy: Record<string, Blocked | null>;
}

const short = (state: GameState, cost: number): Blocked | null =>
  state.gold >= cost ? null : { why: 'gold', missing: cost - state.gold };

/** What can be built on an empty spot. */
export function buildOffer(state: GameState, world: World, spotId: string): BuildOffer | null {
  const spot = world.spots.get(spotId);
  if (!spot || buildingAt(state, spotId)) return null;
  // A spot may take more than one kind of building: everything it takes is offered, its own kind's first.
  const offers = offersAt(state, world, spotId);
  const variants = offers.map((o) => o.variant);
  // A variant may have a price of its own: each is offered at its own, of its own kind.
  const costs: Record<string, number> = {};
  const blockedBy: Record<string, Blocked | null> = {};
  const kinds: Record<string, BuildingKind> = {};
  for (const o of offers) {
    kinds[o.variant.id] = o.kind;
    costs[o.variant.id] = price(state, world, o.kind, 1, o.variant.id);
    blockedBy[o.variant.id] = short(state, costs[o.variant.id]);
  }
  const cost = variants.length > 0 ? Math.min(...variants.map((v) => costs[v.id])) : price(state, world, spot.kind, 1);
  return { kind: spot.kind, takes: kindsOf(spot), kinds, cost, variants, blocked: short(state, cost), costs, blockedBy };
}

export interface UpgradeOffer {
  target: Level;
  cost: number;
  /** Set when the upgrade is the one at which the castle picks what it becomes. */
  variants: readonly VariantDef[] | null;
  blocked: Blocked | null;
  /** With `variants`: what each of them costs and what stands in its way, as the battle will take it. */
  per: Record<string, { cost: number; blocked: Blocked | null }> | null;
}

/** The next level of a standing building, or why there is none. A building at the top level has `blocked.why === 'max'`. */
export function upgradeOffer(state: GameState, world: World, b: BuildingState): UpgradeOffer | { blocked: { why: 'max' } } {
  if (b.level >= 3) return { blocked: { why: 'max' } };
  const target = (b.level + 1) as Level;
  const cost = price(state, world, b.kind, target, b.variantId);
  const variants = b.kind === 'castle' && b.level === 1 ? allowedVariants(state, world, 'castle') : null;
  const castle = state.buildings[CASTLE_SPOT];
  const blocked: Blocked | null = b.kind !== 'castle' && castle.level < target ? { why: 'castle', needs: target } : short(state, cost);
  const per: Record<string, { cost: number; blocked: Blocked | null }> | null = variants ? {} : null;
  if (per) for (const v of variants!) {
    const c = price(state, world, b.kind, target, v.id);
    per[v.id] = { cost: c, blocked: short(state, c) };
  }
  return { target, cost, variants, blocked, per };
}

/** One number of a building that the next level changes. */
export interface Gain {
  what: 'income' | 'incomeCap' | 'damage' | 'soldiers' | 'soldierDamage' | 'soldierHp' | 'hp' | 'dash' | 'volley' | 'burn' | 'slow' | 'fire';
  from: number;
  to: number;
}

interface Numbers {
  hp: number;
  income: number;
  incomeCap: number | null;
  damage: number;
  squad: { size: number; damage: number; hp: number } | null;
  /** The castle only: what the king's rush deals at this level of it. */
  dash: number | null;
  /** What a building that burns those near it takes from them a second; 0 for one that does not. */
  burn: number;
  /** By how many percent it slows those near it; and what its stones of fire take from the tarred a second (0: plain stones, or none). */
  slow: number;
  fire: number;
}

/** What the king's rush deals with the castle at a level. */
export function dashDamage(world: World, level: number, state?: GameState): number | null {
  const ability = abilityOf(world, state);
  if (!ability) return null;
  return ability.damageByLevel?.[level - 1] ?? ability.damage;
}

/** The king's ability in this battle: a perk may have put another in place of the rush. Without a battle, the one of the data. */
/** The name of the king's ability as the player reads it: a perk may put another in place of the rush. */
export function abilityName(world: World, state?: GameState): string {
  const kind = abilityOf(world, state)?.kind ?? 'dash';
  const key = `ability.${kind}`;
  return kind !== 'dash' && Object.hasOwn(STR, key) ? STR[key] : UI.ability;
}

export function abilityOf(world: World, state?: GameState): AbilityDef | null {
  const king = world.content.king;
  if (!king) return null;
  return state ? kingAbility(state, world, king) : king.ability;
}

function numbersOf(state: GameState, world: World, spotId: string): Numbers {
  const b = state.buildings[spotId];
  const squad = squadOf(state, world, b);
  const variant = world.content.buildings[b.kind].variants.find((v) => v.id === b.variantId);
  const income = variant?.income;
  return {
    hp: maxHp(state, world, b),
    income: incomeOf(state, world, b),
    incomeCap: income?.type === 'growth' ? income.capPerLevel[b.level - 1] : null,
    damage: buildingAttack(state, world, b)?.damage ?? 0,
    squad: squad ? { size: squad.size, damage: squad.damage, hp: squad.maxHp } : null,
    dash: b.kind === 'castle' ? dashDamage(world, b.level, state) : null,
    burn: buildingAura(state, world, b)?.dps ?? 0,
    slow: Math.round((1 - (buildingAura(state, world, b)?.slowMul ?? 1)) * 100),
    fire: shotOf(world, b)?.ignite?.dps[b.level - 1] ?? 0,
  };
}

/**
 * What a level of a building gives over the present one, in the game's own numbers: the upgrade is
 * tried on a copy of the battle and the building is asked about itself before and after, so that
 * everything that has a say in its numbers has it here too. Only what changes is listed, the most
 * telling first. `variantId` is what the castle becomes when the upgrade is the one that decides it.
 */
export function upgradeGains(state: GameState, world: World, b: BuildingState, target: Level, variantId?: string): Gain[] {
  const after = structuredClone(state);
  const copy = after.buildings[b.spotId];
  copy.level = target;
  if (variantId !== undefined) copy.variantId = variantId;
  const was = numbersOf(state, world, b.spotId);
  const will = numbersOf(after, world, b.spotId);
  const out: Gain[] = [];
  const add = (what: Gain['what'], from: number, to: number): void => {
    if (Math.abs(to - from) > 1e-9) out.push({ what, from, to });
  };
  add('income', was.income, will.income);
  if (will.burn !== was.burn) add('burn', was.burn, will.burn);
  add('fire', was.fire, will.fire);
  add('slow', was.slow, will.slow);
  if (was.dash !== null && will.dash !== null) add(abilityOf(world, state)?.kind === 'volley' ? 'volley' : 'dash', was.dash, will.dash);
  if (was.incomeCap !== null && will.incomeCap !== null) add('incomeCap', was.incomeCap, will.incomeCap);
  add('damage', was.damage, will.damage);
  if (was.squad && will.squad) {
    add('soldiers', was.squad.size, will.squad.size);
    add('soldierDamage', was.squad.damage, will.squad.damage);
    add('soldierHp', was.squad.hp, will.squad.hp);
  }
  add('hp', was.hp, will.hp);
  return out;
}

/** Enemies still to be dealt with tonight: those on the field and those yet to come. */
export function enemiesLeft(state: GameState): number {
  let n = state.spawns.length;
  for (const u of state.units) if (u.side === 'enemy' && u.hp > 0) n += 1;
  return n;
}

/**
 * What a tower is on this land, in the land's own numbers, where the land has a form of its own for
 * it (a land of the march: `AuraDef.march`, `BuildingAttackDef.march`): a line for its card, under
 * the words. Empty where the tower is the one it is everywhere.
 */
export function landFacts(world: World, kind: BuildingKind, variantId: string): string {
  if (!world.land.march) return '';
  const v = world.content.buildings[kind]?.variants.find((x) => x.id === variantId);
  const out: string[] = [];
  if (v?.aura?.march) {
    const aura = { ...v.aura, ...v.aura.march };
    const slow = aura.slowMul ?? 1;
    const byLevel = (typeof slow === 'number' ? [slow, slow, slow] : [...slow]).map((m) => Math.round((1 - m) * 100));
    out.push(UI.marchAura(aura.radius, byLevel, aura.tarSec ?? 0));
  }
  if (v?.attack?.march) {
    const shot = shotOf(world, { kind, variantId })!;
    const by = world.content.combat.shotDamageByLevel;
    const ignite = shot.ignite;
    const first = ignite ? ignite.dps.findIndex((d) => d > 0) + 1 : 0;
    out.push(UI.marchShot(by.map((m) => Math.round(shot.damage * m * 10) / 10), first, ignite ? ignite.dps.filter((d) => d > 0) : [], ignite?.sec ?? 0));
  }
  return out.join(' ');
}

/** The words of a variant on this land: the land's own (`variant.<id>.march`) on a land of the march, where the game has them. */
export function variantWords(world: World, variantId: string): string {
  const own = `variant.${variantId}.march`;
  if (world.land.march && Object.hasOwn(STR, own)) return STR[own];
  const key = `variant.${variantId}.desc`;
  return Object.hasOwn(STR, key) ? STR[key] : key;
}
