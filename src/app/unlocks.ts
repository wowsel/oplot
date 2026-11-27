/**
 * What a victory opens. The lands are a ladder: each opens with a victory on the one before it, in
 * the order of the game's data; the mutations open once any land is won. A victory is written down in `meta.won[landId]` when a battle that is not the
 * developer's ends won (see `GameStorage.markWon`); `GameStorage.wonLands()` gives the list these
 * functions take. Plain functions: tested without a browser.
 */
import type { Content } from '../sim';

/** The land a new player starts on: the first of the game's data. It is always open. */
export const firstLand = (content: Content): string => Object.keys(content.lands)[0];

/** The lands in the order of the ladder: the order of the game's data. */
export const ladder = (content: Content): string[] => Object.keys(content.lands);

/**
 * The land that must be won before `landId` opens; null for a land that is open. The first land is
 * always open; each one after it waits for a victory on the land before it — a plain victory, with
 * or without mutations. `opened` names the lands that are open whatever the ladder says (what a
 * player had open before there was a ladder).
 */
export function lockedBy(content: Content, won: readonly string[], landId: string, opened: readonly string[] = []): string | null {
  const order = ladder(content);
  const i = order.indexOf(landId);
  if (i <= 0 || opened.includes(landId)) return null;
  return won.includes(order[i - 1]) ? null : order[i - 1];
}

/** Whether a land can be played. */
export const landOpen = (content: Content, won: readonly string[], landId: string, opened: readonly string[] = []): boolean =>
  Object.hasOwn(content.lands, landId) && lockedBy(content, won, landId, opened) === null;

/** The land a victory on `landId` opens: the next of the ladder, or null after the last. */
export const nextLand = (content: Content, landId: string): string | null => {
  const order = ladder(content);
  const i = order.indexOf(landId);
  return i >= 0 && i + 1 < order.length ? order[i + 1] : null;
};

/** Whether the mutations are open to the player: after a victory on any land of the game. */
export const mutationsOpen = (content: Content, won: readonly string[]): boolean =>
  won.some((landId) => Object.hasOwn(content.lands, landId));

/**
 * The most a lost battle can score: every night but the last one held with the castle whole. A stored
 * record above it was set by a victory — how the victories of before they were written down are told.
 */
export const lostAtMost = (content: Content): number =>
  (content.economy.nights - 1) * (content.economy.nightScoreBase + content.economy.nightScoreCastle);
