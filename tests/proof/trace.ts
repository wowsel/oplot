/**
 * The trace of a battle played by a bot with the empty loadout: on every step the digest of the whole
 * state and a hash of the events the step gave, folded into one hash a night (with the day before it).
 * Plan 14: the mechanism of the modifiers must leave such a battle exactly as it was, step for step.
 */
import { CONTENT } from '../../src/content';
import { LIMITS, RECKLESS, SENSIBLE, TOWERS, TOWERS_MIX, TROOPS, contentPrint, playGame, type Strategy } from '../../src/balance';
import { createWorld, digestOf, type Content, type GameState } from '../../src/sim';

/** FNV-1a, 32 bits, over a text; `h` carries a hash on. */
export function fnv(text: string, h = 0x811c9dc5): number {
  let out = h;
  for (let i = 0; i < text.length; i += 1) out = Math.imul(out ^ text.charCodeAt(i), 0x01000193);
  return out >>> 0;
}

const hex = (h: number): string => h.toString(16).padStart(8, '0');

export interface NightTrace {
  /** The hash of every step of the day before the night and of the night itself. */
  hash: string;
  /** Steps of the night. */
  steps: number;
}

export interface BattleTrace {
  land: string;
  strategy: string;
  seed: number;
  won: boolean;
  score: number;
  nights: NightTrace[];
}

export interface Golden {
  /** The fingerprint of the content the battles were played on. */
  content: string;
  battles: BattleTrace[];
  /**
   * The battles of the lands of the march, a list of their own (plan 25): a new land adds to this one
   * and leaves the first list, written before the rule of the march, as it was.
   */
  march: BattleTrace[];
}

export { contentPrint } from '../../src/balance';

/** The battles of the golden file: three strategies, three seeds, both lands. Not to be changed once written. */
export const LANDS = ['greenford', 'stonepass'] as const;
export const PLAYERS: readonly Strategy[] = [SENSIBLE, RECKLESS, TOWERS];
export const SEEDS = [1, 2, 3] as const;

/** Plays one battle with the empty loadout and gives its trace. */
export function traceOf(land: string, strategy: Strategy, seed: number): BattleTrace {
  const world = createWorld(CONTENT, land);
  const nights: NightTrace[] = [];
  let hash = 0x811c9dc5, steps = 0, day = 1;
  const close = (): void => { nights.push({ hash: hex(hash), steps }); hash = 0x811c9dc5; steps = 0; };
  const watch = (state: GameState): void => {
    // The step that ends a night belongs to it, though the state already stands in the next day.
    hash = fnv(JSON.stringify(state.events), fnv(digestOf(state), hash));
    if (state.phase === 'night') steps += 1;
    else if (state.day !== day || state.phase !== 'day') { steps += 1; close(); day = state.day; }
  };
  const game = playGame(world, strategy, seed, { ...LIMITS, watch });
  return { land, strategy: strategy.id, seed, won: game.won, score: game.score, nights };
}

/** The second list: the land of the march, by its own rows — towers by the spots, troops alone — and by the bot of the other lands. */
export const MARCH_LANDS = ['serpentine'] as const;
export const MARCH_PLAYERS: readonly Strategy[] = [TOWERS_MIX, TROOPS, SENSIBLE];

export function goldenNow(): Golden {
  const battles: BattleTrace[] = [], march: BattleTrace[] = [];
  for (const land of LANDS) for (const strategy of PLAYERS) for (const seed of SEEDS) battles.push(traceOf(land, strategy, seed));
  for (const land of MARCH_LANDS) for (const strategy of MARCH_PLAYERS) for (const seed of SEEDS) march.push(traceOf(land, strategy, seed));
  return { content: contentPrint(CONTENT), battles, march };
}
