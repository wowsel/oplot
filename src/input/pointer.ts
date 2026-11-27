/**
 * The one handler of touches and clicks on the field. It listens on the stage alone: the panels
 * of the interface lie in a layer beside it, so a press on a button never gets here. What a press
 * means is decided by `readTap`, the table of the design; the handler itself only tells a tap from
 * a drag and passes on what it found.
 */
import type { Phase } from '../sim';
import { FieldGestures, stickZone, type FieldAction, type PointerKind, type PointerSample } from './gestures';

/** What a short tap on the field means. */
export type TapMeaning =
  | { type: 'card'; spotId: string }
  | { type: 'squadHold'; x: number; y: number }
  | { type: 'squadFollow' }
  | { type: 'squadHome' }
  /** A press on a soldier: his squad is the one chosen now, as by its badge. */
  | { type: 'select'; squad: string }
  /** A tap on open ground with nothing chosen: by day it puts the open card away. */
  | { type: 'none' };

export interface TapContext {
  phase: Phase;
  /** Spot ids of the chosen squads' barracks. */
  selection: readonly string[];
  /** The point tapped, in cells. */
  x: number;
  y: number;
  /** The building spot under the tap, if any, and what stands on it. */
  spotId: string | null;
  spotIsBarracks: boolean;
  /** The tap is on the plot itself, not only within the reach a finger is given round it or on the body above it. */
  spotCore: boolean;
  onKing: boolean;
  /** The squad of the player's soldier under the tap, if any; and whether the tap is clearly on the man. */
  squad: string | null;
  squadClear: boolean;
}

/** The table of the design: where a tap landed, and what it is. */
export function readTap(c: TapContext): TapMeaning {
  if (c.phase !== 'day' && c.phase !== 'night') return { type: 'none' };
  if (c.selection.length > 0) {
    // With a squad chosen a tap is an order, and a building spot does not open its card.
    if (c.onKing) return { type: 'squadFollow' };
    // A press clearly on a soldier of another squad chooses that squad instead: it is not «стоять здесь».
    // On a man of the squad chosen, or beside anybody, it is a place on the ground like any other.
    if (c.squad !== null && c.squadClear && !(c.selection.length === 1 && c.selection[0] === c.squad)) return { type: 'select', squad: c.squad };
    if (c.spotId !== null && c.spotIsBarracks && c.selection.includes(c.spotId)) return { type: 'squadHome' };
    return { type: 'squadHold', x: c.x, y: c.y };
  }
  // By day a building wins over a soldier standing before it, unless the press is clearly on the man —
  // and a press on the plot itself is always the building's: men stand at their houses, and the house
  // must stay easy to open. By night there is no card to open, and the man wins.
  if (c.squad !== null && (c.phase === 'night' || c.spotId === null || (c.squadClear && !c.spotCore))) return { type: 'select', squad: c.squad };
  if (c.phase === 'day' && c.spotId !== null) return { type: 'card', spotId: c.spotId };
  return { type: 'none' };
}

export interface FieldEvents {
  /** A short tap at a point of the stage, in points. */
  tap(sx: number, sy: number): void;
  /** The field is dragged by this many points. */
  drag(dx: number, dy: number): void;
  /** The wheel or a pinch: zoom by `factor` about a point. */
  zoom(factor: number, sx: number, sy: number): void;
  /** The joystick: where it was put down and how far it is pushed; `on` is false when it is let go. */
  stick(on: boolean, ox: number, oy: number, x: number, y: number): void;
  /** The mouse moved over the field without a button held. */
  hover(sx: number, sy: number): void;
  leave(): void;
  /** The right button: take the choice off. */
  cancel(): void;
}

const kindOf = (e: PointerEvent): PointerKind => (e.pointerType === 'mouse' ? 'mouse' : e.pointerType === 'pen' ? 'pen' : 'touch');

/** Starts listening on the stage. Returns the function that stops it. */
export function listenToField(stage: HTMLElement, on: FieldEvents): () => void {
  const gestures = new FieldGestures({
    inStickZone: (x, y) => {
      const r = stage.getBoundingClientRect();
      return stickZone(r.width, r.height)(x, y);
    },
  });
  const held = new Set<number>();

  const sample = (e: PointerEvent | WheelEvent | MouseEvent): PointerSample => {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp };
  };

  const act = (actions: readonly FieldAction[]): void => {
    for (const a of actions) {
      if (a.type === 'tap') on.tap(a.x, a.y);
      else if (a.type === 'pan') on.drag(a.dx, a.dy);
      else if (a.type === 'pinch') {
        on.drag(a.dx, a.dy);
        if (a.factor !== 1) on.zoom(a.factor, a.x, a.y);
      } else on.stick(a.on, a.ox, a.oy, a.x, a.y);
    }
  };

  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (held.has(e.pointerId)) return;
    held.add(e.pointerId);
    gestures.down(e.pointerId, sample(e), kindOf(e));
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that cannot be captured still works while it stays over the stage.
    }
  };

  const move = (e: PointerEvent): void => {
    const p = sample(e);
    if (held.has(e.pointerId)) act(gestures.move(e.pointerId, p));
    else if (e.pointerType === 'mouse') on.hover(p.x, p.y);
  };

  const up = (e: PointerEvent): void => {
    if (!held.delete(e.pointerId)) return;
    act(gestures.up(e.pointerId, sample(e)));
  };

  const cancel = (e: PointerEvent): void => {
    if (!held.delete(e.pointerId)) return;
    act(gestures.cancel(e.pointerId));
  };

  const wheel = (e: WheelEvent): void => {
    e.preventDefault();
    const p = sample(e);
    // One notch of a wheel is about 100; a trackpad sends many small steps.
    on.zoom(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
  };

  const menu = (e: PointerEvent): void => {
    e.preventDefault();
    // A long press on a touch screen asks for the menu too; only the right button means "take the choice off".
    if (e.pointerType === 'mouse' || e.pointerType === undefined) on.cancel();
  };

  const leave = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') on.leave();
  };

  // A window that loses the touches gets no word of their end.
  const lost = (): void => {
    held.clear();
    act(gestures.reset());
  };

  stage.addEventListener('pointerdown', down);
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', cancel);
  stage.addEventListener('pointerleave', leave);
  stage.addEventListener('wheel', wheel, { passive: false });
  stage.addEventListener('contextmenu', menu as EventListener);
  window.addEventListener('blur', lost);
  return () => {
    stage.removeEventListener('pointerdown', down);
    stage.removeEventListener('pointermove', move);
    stage.removeEventListener('pointerup', up);
    stage.removeEventListener('pointercancel', cancel);
    stage.removeEventListener('pointerleave', leave);
    stage.removeEventListener('wheel', wheel);
    stage.removeEventListener('contextmenu', menu as EventListener);
    window.removeEventListener('blur', lost);
  };
}
