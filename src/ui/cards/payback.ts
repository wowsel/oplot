/**
 * Whether gold put into income comes back before the battle ends. Income is paid in the morning
 * after a night, and after the last night nothing is paid: on the day before night d of N a purchase
 * has N − d mornings ahead of it. Everything here is asked of the game's own rules on a copy of the
 * battle, so that a granary that grows, a discount or a modifier has its say.
 *
 * A farm destroyed at night pays nothing the next morning; that is left out of the count — the
 * figures are for a farm that stands.
 */
import {
  CASTLE_SPOT, allowedVariants, incomeOf, offersAt, nextGrowth, price,
  type BuildingState, type GameState, type Level, type World,
} from '../../sim';

export interface Payback {
  /** What it costs. */
  price: number;
  /** What it adds to the income of the first morning. */
  added: number;
  /** After how many mornings what it added has covered its price; null when it never does. */
  nights: number | null;
  /** How many mornings are still to come in this battle. */
  payoutsLeft: number;
  /** What it brings by the end of the battle, less its price: negative when it does not pay back. */
  net: number;
  /** Whether it pays back before the battle ends. */
  pays: boolean;
}

/** The mornings still to come: income is paid after every night but the last. */
export function payoutsLeft(state: GameState, world: World): number {
  return Math.max(0, world.content.economy.nights - state.day);
}

/** Far enough ahead to find when a purchase pays back, whatever the battle's length. */
const HORIZON = 60;

/**
 * A building of the spot at `level` (built anew when the spot is empty; `variantId` for a new
 * building, or for the castle at the upgrade that decides what it becomes), against what stands there now.
 */
export function payback(state: GameState, world: World, spotId: string, level: Level, variantId?: string): Payback | null {
  const spot = spotId === CASTLE_SPOT ? { kind: 'castle' as const } : world.spots.get(spotId);
  if (!spot) return null;
  const before = structuredClone(state);
  const after = structuredClone(state);
  const now: BuildingState | undefined = before.buildings[spotId];
  // An empty spot that takes two kinds: the kind is the one the variant asked for makes.
  const kind = now?.kind ?? offersAt(state, world, spotId).find((o) => o.variant.id === variantId)?.kind ?? spot.kind;
  if (now && level <= now.level) return null;
  const then: BuildingState = now
    ? { ...after.buildings[spotId], level, variantId: variantId ?? now.variantId }
    : { spotId, kind, variantId: variantId ?? null, level, hp: 1, ruined: false, destroyedTonight: false, growth: 0 };
  after.buildings[spotId] = then;
  const cost = price(state, world, kind, level, then.variantId);
  const left = payoutsLeft(state, world);
  let gained = 0, added = 0, net = -cost;
  let nights: number | null = null;
  for (let k = 1; k <= HORIZON; k += 1) {
    const was = now ? incomeOf(before, world, before.buildings[spotId]) : 0;
    const will = incomeOf(after, world, then);
    if (k === 1) added = will - was;
    gained += will - was;
    if (k <= left) net = gained - cost;
    if (nights === null && gained >= cost) nights = k;
    // The morning counts for a granary on both sides.
    if (now) before.buildings[spotId].growth = nextGrowth(before, world, before.buildings[spotId]);
    then.growth = nextGrowth(after, world, then);
  }
  if (added <= 0 && gained <= 0) return null;
  return { price: cost, added, nights, payoutsLeft: left, net, pays: nights !== null && nights <= left };
}

/** Every purchase for income the player still has before him: each farm to build, each one to raise a level. */
export function economyChoices(state: GameState, world: World): Payback[] {
  const out: Payback[] = [];
  for (const spot of world.land.spots) {
    if (spot.kind !== 'mill' && spot.kind !== 'mine') continue;
    const b = state.buildings[spot.id];
    if (!b) {
      for (const v of allowedVariants(state, world, spot.kind)) {
        const p = payback(state, world, spot.id, 1, v.id);
        if (p) out.push(p);
      }
    } else if (b.level < 3 && !b.ruined) {
      const p = payback(state, world, spot.id, (b.level + 1) as Level);
      if (p) out.push(p);
    }
  }
  return out;
}

/** By day: there is something for income left to buy, and none of it pays back before the end. */
export function economyOver(state: GameState, world: World): boolean {
  if (state.phase !== 'day') return false;
  const choices = economyChoices(state, world);
  return choices.length > 0 && choices.every((c) => !c.pays);
}
