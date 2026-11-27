/**
 * The keyboard. Keys are told apart by where they are on the board (`event.code`), not by the
 * letter they type: on a Russian layout the key W types «ц».
 */

const UP = ['KeyW', 'ArrowUp'];
const DOWN = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const MOVE_KEYS = new Set([...UP, ...DOWN, ...LEFT, ...RIGHT]);
/** Keys the game takes for itself: the browser must not scroll the page or press a focused button with them. */
/** A key for each squad in the order of the badges: with the houses of an order a land holds up to nine. */
export const SQUAD_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'];
const ALT = ['AltLeft', 'AltRight'];
const TAKEN = new Set([...MOVE_KEYS, ...SQUAD_KEYS, 'Backquote', 'Space', 'Enter', 'NumpadEnter', 'Escape', 'KeyM', 'KeyF', 'Tab']);

/** The direction the held keys ask for: no longer than 1; opposite keys cancel out. */
export function moveVector(held: ReadonlySet<string>): { x: number; y: number } {
  const any = (codes: readonly string[]): boolean => codes.some((c) => held.has(c));
  const x = (any(RIGHT) ? 1 : 0) - (any(LEFT) ? 1 : 0);
  const y = (any(DOWN) ? 1 : 0) - (any(UP) ? 1 : 0);
  const len = Math.hypot(x, y);
  return len === 0 ? { x: 0, y: 0 } : { x: x / len, y: y / len };
}

export interface KeyEvents {
  /** The direction changed; (0, 0) when the last key is let go. */
  move(x: number, y: number): void;
  ability(): void;
  /** Enter went down (true) or up (false): the night starts when it is held long enough. */
  nightKey(down: boolean): void;
  escape(): void;
  /** M: all sound off, or on again. */
  mute(): void;
  /** Tab went down (true) or up (false): the whole land is shown — held for a look, tapped to stay. */
  wholeLand(down: boolean): void;
  /** F: the night twice as fast, or back to its pace. */
  faster(): void;
  /** Keys 1–9 choose a squad by its place on the panel, from 0; the key left of 1 chooses all (`'all'`). */
  squad(which: number | 'all'): void;
  /** Alt went down (true) or up (false): the notes over the buildings are shown while it is held. */
  info(down: boolean): void;
  /** The window lost the keyboard: every held key counts as let go. */
  released(): void;
}

/** Starts listening. Returns the function that stops it. */
export function listenToKeys(target: Window, on: KeyEvents): () => void {
  const held = new Set<string>();
  let last = { x: 0, y: 0 };

  const report = (): void => {
    const v = moveVector(held);
    if (v.x === last.x && v.y === last.y) return;
    last = v;
    on.move(v.x, v.y);
  };

  const down = (e: KeyboardEvent): void => {
    // Alt is the game's own key: the browser's menu must not open on it.
    if (ALT.includes(e.code)) {
      e.preventDefault();
      if (!e.repeat && !e.ctrlKey && !e.metaKey) on.info(true);
      return;
    }
    // With Alt held for the notes the other keys stay the game's (and Alt with an arrow does not leave the page); with Ctrl or Cmd they are the browser's.
    if (e.ctrlKey || e.metaKey) return;
    if (!TAKEN.has(e.code)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (MOVE_KEYS.has(e.code)) {
      held.add(e.code);
      report();
    } else if (e.code === 'Space') on.ability();
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') on.nightKey(true);
    else if (e.code === 'Escape') on.escape();
    else if (e.code === 'KeyM') on.mute();
    else if (e.code === 'KeyF') on.faster();
    else if (e.code === 'Tab') on.wholeLand(true);
    else if (e.code === 'Backquote') on.squad('all');
    else if (SQUAD_KEYS.includes(e.code)) on.squad(SQUAD_KEYS.indexOf(e.code));
  };

  const up = (e: KeyboardEvent): void => {
    if (ALT.includes(e.code)) {
      // Let go without a default: a browser that opens its menu on Alt alone does not.
      e.preventDefault();
      on.info(false);
      return;
    }
    if (!TAKEN.has(e.code)) return;
    e.preventDefault();
    if (MOVE_KEYS.has(e.code)) {
      held.delete(e.code);
      report();
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') on.nightKey(false);
    else if (e.code === 'Tab') on.wholeLand(false);
  };

  const letGo = (): void => {
    held.clear();
    report();
    on.nightKey(false);
    on.released();
  };

  const hidden = (): void => {
    if (target.document.hidden) letGo();
  };

  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', letGo);
  target.document.addEventListener('visibilitychange', hidden);
  return () => {
    target.removeEventListener('keydown', down);
    target.removeEventListener('keyup', up);
    target.removeEventListener('blur', letGo);
    target.document.removeEventListener('visibilitychange', hidden);
  };
}
