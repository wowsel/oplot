/** Small decisions of the app, as plain functions: they are tested without a browser. */

/**
 * Whether the game opens as on a touch screen. Only where the main pointer is a finger: a laptop
 * with a touch screen has a mouse for its main pointer and is a desk.
 */
export const startsAsTouch = (media: { coarse: boolean }): boolean => media.coarse;

/** What the game takes the player's device for after a press: it follows what is really used. A pen changes nothing. */
export function nextTouch(touch: boolean, pointerType: string): boolean {
  if (pointerType === 'touch') return true;
  if (pointerType === 'mouse') return false;
  return touch;
}

/** For this long after a battle ends Enter and Space do nothing: the key may still be the last blow of the battle. */
export const CONFIRM_AFTER_END_MS = 900;

/**
 * What Enter or Space means outside the fight: into battle from the lands, on from the pause,
 * again from the result. Null while the battle is being played: there the keys are the game's.
 * 'wait' swallows the key without doing anything.
 */
export function confirmTarget(at: { screen: 'lands' | 'battle'; paused: boolean; over: boolean; sinceEndMs: number }):
  'play' | 'resume' | 'again' | 'wait' | null {
  if (at.screen === 'lands') return 'play';
  if (at.over) return at.sinceEndMs > CONFIRM_AFTER_END_MS ? 'again' : 'wait';
  if (at.paused) return 'resume';
  return null;
}
