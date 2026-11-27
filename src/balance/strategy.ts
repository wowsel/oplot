/**
 * Strategies of the balance run: what a bot buys by day and how it leads the king. A strategy is a
 * list of wishes in the order of their importance; the bot buys the first one it does not have yet,
 * and saves for it when it cannot pay.
 */
import {
  CASTLE_SPOT, buildingAt, flag, offersAt, price, repairCost,
  nextRandom, type Command, type GameState, type Level, type World,
} from '../sim';

/** A building the bot wants to have: on this spot, of this variant, of at least this level. */
export interface Wish {
  spotId: string;
  /** The variant to choose when the choice is made: on building, and for the castle on its first upgrade. */
  variantId: string;
  level: Level;
  /** The variant taken when `variantId` is locked in this battle. */
  fallback?: string;
  /** Gold the bot wants to keep after paying for this wish. Until it has that much it passes on to the next wish instead of waiting. */
  spare?: number;
  /**
   * The variant is what the row is about: when the battle does not offer it, the buying throws instead
   * of passing the wish over. A row of tar towers that quietly built nothing would be a row of nothing.
   */
  must?: boolean;
}

/**
 * How the bot leads the king. `castle`: stays by the castle and fights whoever comes to it. `lane`:
 * meets the night's biggest wave in its pass and falls back to the castle when badly hurt. `kite`:
 * strikes from the reach of his weapon and steps back from whoever gets nearer. `reckless`: a careless
 * player's hand — straight at the nearest enemy wherever it is, the rush whenever it is ready, never back.
 */
export type KingStyle = 'castle' | 'lane' | 'kite' | 'reckless';

export interface Strategy {
  id: string;
  /** For the report, in the player's language. */
  title: string;
  king: KingStyle;
  /**
   * Not one player but a family of them: every game is played by another of its members, who buys
   * in a slightly different order, keeps a little gold back and posts his squads his own way. The
   * share of wins of a family is a smooth measure; that of one fixed order is a threshold.
   */
  family?: boolean;
  /** Everything the bot wants, most wanted first. Asked again after every purchase. */
  wishes(state: GameState, world: World): Wish[];
  /**
   * The gate each barracks' squad is posted at for the coming night, by the barracks' spot. A squad not
   * named stands where every bot's does. A strategy with posts waits by day until its squads have walked there.
   */
  posts?(state: GameState, world: World): Record<string, string>;
  /**
   * The very place each squad holds for the coming night, by its barracks' spot: a player's own posts,
   * read from his record. Told after everything else, so it is these that stand; the day waits for the
   * squads to get there, as with `posts`.
   */
  postsAt?(state: GameState, world: World): Record<string, { x: number; y: number }>;
}

/**
 * The next thing a strategy buys now, or null when the day's buying is over: nothing is wanted, or
 * the first wanted thing costs more than there is.
 * `reserve` is gold the buyer never goes below.
 * A mine in ruins is raised with the gold that is left over, not before everything else: a mine that
 * falls every night costs half its price every morning and pays nothing, and a bot that raised it
 * first went without its castle (plan 13: the cause of the cliff on nights 7–8).
 * Under «Цена ошибки» the barracks and the towers in ruins come before every purchase (plan 26);
 * without it nothing but a mine is ever a ruin, and the buying is what it was.
 */
export function nextPurchase(state: GameState, world: World, strategy: Strategy, reserve = 0): Command | null {
  const castle = state.buildings[CASTLE_SPOT].level;
  /** The first ruin there is gold for; taken when nothing else can be bought. */
  let repair: Command | null = null;
  const wishes = strategy.wishes(state, world);
  // Under the mutation that ruins whatever falls, what fights is raised before anything is bought —
  // half the price for the whole building — and the bot saves for it; the farms wait, as a mine does.
  if (flag(state, world, 'allBuildingsRuin')) {
    for (const wish of wishes) {
      const b = buildingAt(state, wish.spotId);
      if (!b?.ruined || world.content.buildings[b.kind].economic) continue;
      return state.gold >= repairCost(state, world, b) + reserve ? { type: 'repair', spotId: wish.spotId } : null;
    }
  }
  for (const wish of wishes) {
    const spot = wish.spotId === CASTLE_SPOT ? undefined : world.spots.get(wish.spotId);
    const b = buildingAt(state, wish.spotId);
    if (!b && !spot) continue;
    const spare = wish.spare ?? 0;
    if (b?.ruined) {
      // Only a mine stays in ruins; it gives nothing until it is repaired.
      if (!repair && state.gold >= repairCost(state, world, b) + spare + reserve) repair = { type: 'repair', spotId: wish.spotId };
      continue;
    }
    if (b && b.level >= wish.level) continue;
    const target = ((b?.level ?? 0) + 1) as Level;
    // Nothing rises above the castle: this wish waits for the castle, the next ones do not.
    if (wish.spotId !== CASTLE_SPOT && target > castle) continue;
    // A spot may take more kinds than one: what is built is of the kind the wish's variant belongs to.
    const offers = offersAt(state, world, wish.spotId);
    const offered = (id: string | undefined) => (id === undefined ? undefined : offers.find((o) => o.variant.id === id));
    const kind = b?.kind ?? (offered(wish.variantId) ?? offered(wish.fallback))?.kind ?? spot!.kind;
    if (state.gold < price(state, world, kind, target, b ? b.variantId : wish.variantId) + spare + reserve) {
      // A wish with a reserve is taken when it comes cheap; it does not hold up what comes after it.
      if (spare > 0) continue;
      return repair;
    }
    // A locked variant gives way to the wish's fallback; without one the building is passed over.
    const open = (id: string | undefined): id is string => offered(id) !== undefined;
    const variantId = open(wish.variantId) ? wish.variantId : open(wish.fallback) ? wish.fallback : undefined;
    if (!b) {
      if (variantId === undefined && wish.must) throw new Error(`${strategy.id}: the variant ${wish.variantId} is not on offer for ${wish.spotId} in this battle`);
      if (variantId === undefined) continue;
      return { type: 'build', spotId: wish.spotId, variantId };
    }
    // The castle chooses on its first upgrade; a choice that is locked and has no fallback is the strategy's fault, and the game says so.
    return b.variantId === null ? { type: 'upgrade', spotId: wish.spotId, variantId: variantId ?? wish.variantId } : { type: 'upgrade', spotId: wish.spotId };
  }
  return repair;
}

/** One member of a family of players: what makes his game differ from his neighbour's. */
export interface Player {
  seed: number;
  /** Gold he never goes below when buying. */
  reserve: number;
  /** How likely he is to take the next thing on his list before the one before it. */
  fickle: number;
}

/** The member of a family who plays the game of this seed. */
export function playerOf(seed: number): Player {
  const rng = { rng: seed ^ 0x2c1b3c6d };
  nextRandom(rng);
  return { seed, reserve: Math.floor(nextRandom(rng) * 4), fickle: 0.15 + nextRandom(rng) * 0.3 };
}

/**
 * A player's own order of the wishes: neighbours change places here and there, twice over, so that
 * a wish moves at most two places. The same player always changes the same places.
 */
export function ownOrder(wishes: readonly Wish[], player: Player): Wish[] {
  const out = [...wishes];
  const rng = { rng: player.seed ^ 0x7f4a7c15 };
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i + 1 < out.length; i += 1) {
      if (nextRandom(rng) >= player.fickle) continue;
      [out[i], out[i + 1]] = [out[i + 1], out[i]];
      i += 1;
    }
  }
  return out;
}
