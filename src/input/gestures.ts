/**
 * Telling a tap from a drag. Plain arithmetic over pointer samples: no DOM here, so it is tested
 * without a browser. The joystick and the pinch join this file with the touch controls.
 */

/** A finger that moved further than this many points is dragging, not tapping. */
export const TAP_SLOP = 10;
/** A touch held longer than this many milliseconds is not a tap. */
export const TAP_MS = 300;

export interface PointerSample {
  /** Position in points, relative to the field. */
  x: number;
  y: number;
  /** Milliseconds, from any clock that only goes forward. */
  t: number;
}

export type PointerKind = 'mouse' | 'touch' | 'pen';

export type PressEnd = 'tap' | 'drag' | 'hold';

/**
 * One press from the pointer going down to its going up. While the pointer stays within the slop
 * nothing is reported; once it leaves, every move gives the distance to drag by, the first one
 * including the way covered before the drag was recognised.
 */
export class Press {
  private last: PointerSample;
  private dragging = false;

  constructor(private readonly down: PointerSample, private readonly kind: PointerKind = 'touch') {
    this.last = down;
  }

  get isDragging(): boolean {
    return this.dragging;
  }

  /** The distance to drag by since the last call, or null while the press may still be a tap. */
  move(p: PointerSample): { dx: number; dy: number } | null {
    if (!this.dragging) {
      if (Math.hypot(p.x - this.down.x, p.y - this.down.y) <= TAP_SLOP) return null;
      this.dragging = true;
    }
    const step = { dx: p.x - this.last.x, dy: p.y - this.last.y };
    this.last = p;
    return step;
  }

  /**
   * What the press was. A tap is short and stays in place; a mouse click has no time limit, since
   * a mouse button held still means nothing else.
   */
  end(p: PointerSample): PressEnd {
    if (this.dragging || Math.hypot(p.x - this.down.x, p.y - this.down.y) > TAP_SLOP) return 'drag';
    if (this.kind !== 'mouse' && p.t - this.down.t > TAP_MS) return 'hold';
    return 'tap';
  }
}

/* ---------- several fingers at once: the joystick, the drag, the pinch ---------- */

/** How far the finger goes from where it came down for the joystick to be pushed all the way, in points. */
export const STICK_RADIUS = 52;

export type FieldAction =
  /** A short tap at a point. */
  | { type: 'tap'; x: number; y: number }
  /** The field is dragged by this many points. */
  | { type: 'pan'; dx: number; dy: number }
  /** Two fingers: the field is dragged by (dx, dy) and scaled by `factor` about (x, y). */
  | { type: 'pinch'; factor: number; x: number; y: number; dx: number; dy: number }
  /** The joystick: where it was put down, and how far it is pushed, no longer than 1. `on` is false when it is let go. */
  | { type: 'stick'; on: boolean; ox: number; oy: number; x: number; y: number };

export interface FieldRules {
  /** Whether a touch that came down here may become the joystick. */
  inStickZone(x: number, y: number): boolean;
}

type Role = 'stick' | 'pan';

interface Finger {
  role: Role;
  kind: PointerKind;
  down: PointerSample;
  last: PointerSample;
  /** The finger has left the slop: it is no tap any more. */
  moved: boolean;
  /** Something else made a tap of this finger impossible: a second finger came down beside it. */
  spoiled: boolean;
  /** The joystick has been told of: this finger is the joystick for as long as it is down. */
  engaged: boolean;
}

/**
 * What the fingers on the field are doing, by the table of the design. A touch that comes down in
 * the joystick's zone is the joystick unless it turns out a short tap; any other press drags the
 * field, and two of them pinch it. A finger in the zone that has not yet moved when a second one
 * comes down was the first finger of a pinch, not the joystick: both then pinch. A mouse never is
 * the joystick. Whether the field may be dragged
 * at the moment is for the caller to decide: a drag by night is simply not acted upon.
 */
export class FieldGestures {
  private readonly fingers = new Map<number, Finger>();

  constructor(private readonly rules: FieldRules) {}

  get stickId(): number | null {
    for (const [id, f] of this.fingers) if (f.role === 'stick') return id;
    return null;
  }

  private pans(): Finger[] {
    return [...this.fingers.values()].filter((f) => f.role === 'pan');
  }

  down(id: number, p: PointerSample, kind: PointerKind): void {
    // A finger waiting in the joystick's zone, not yet a joystick, turns out to have begun a pinch.
    if (kind !== 'mouse') {
      for (const f of this.fingers.values()) if (f.role === 'stick' && !f.engaged && !f.moved) f.role = 'pan';
    }
    const stick = kind !== 'mouse' && this.stickId === null && this.rules.inStickZone(p.x, p.y)
      && ![...this.fingers.values()].some((f) => f.kind !== 'mouse');
    const finger: Finger = { role: stick ? 'stick' : 'pan', kind, down: p, last: p, moved: false, spoiled: false, engaged: false };
    this.fingers.set(id, finger);
    // Two fingers on the field are a pinch, whatever they do next: neither is a tap.
    const pans = this.pans();
    if (pans.length >= 2) for (const f of pans) f.spoiled = true;
  }

  move(id: number, p: PointerSample): FieldAction[] {
    const f = this.fingers.get(id);
    if (!f) return [];
    if (!f.moved && Math.hypot(p.x - f.down.x, p.y - f.down.y) > TAP_SLOP) f.moved = true;

    if (f.role === 'stick') {
      f.last = p;
      // Until the finger has moved or stayed, it may still be a tap.
      if (!f.moved && p.t - f.down.t <= TAP_MS) return [];
      f.engaged = true;
      return [this.stick(f, true)];
    }

    const pans = this.pans();
    if (pans.length >= 2) {
      const other = pans.find((o) => o !== f)!;
      const before = Math.hypot(f.last.x - other.last.x, f.last.y - other.last.y);
      const after = Math.hypot(p.x - other.last.x, p.y - other.last.y);
      const dx = (p.x - f.last.x) / 2;
      const dy = (p.y - f.last.y) / 2;
      f.last = p;
      const factor = before > 1 && after > 1 ? after / before : 1;
      return [{ type: 'pinch', factor, x: (p.x + other.last.x) / 2, y: (p.y + other.last.y) / 2, dx, dy }];
    }
    if (!f.moved) return [];
    const step: FieldAction = { type: 'pan', dx: p.x - f.last.x, dy: p.y - f.last.y };
    f.last = p;
    return [step];
  }

  up(id: number, p: PointerSample): FieldAction[] {
    const f = this.fingers.get(id);
    if (!f) return [];
    this.fingers.delete(id);
    const far = f.moved || Math.hypot(p.x - f.down.x, p.y - f.down.y) > TAP_SLOP;
    const long = f.kind !== 'mouse' && p.t - f.down.t > TAP_MS;
    const out: FieldAction[] = [];
    if (!far && !long && !f.spoiled) out.push({ type: 'tap', x: p.x, y: p.y });
    else if (f.role === 'stick') out.push(this.stick(f, false));
    return out;
  }

  cancel(id: number): FieldAction[] {
    const f = this.fingers.get(id);
    if (!f) return [];
    this.fingers.delete(id);
    return f.role === 'stick' ? [this.stick(f, false)] : [];
  }

  /** Lets every finger go: the window lost the touches. */
  reset(): FieldAction[] {
    const out: FieldAction[] = [];
    for (const id of [...this.fingers.keys()]) out.push(...this.cancel(id));
    return out;
  }

  private stick(f: Finger, on: boolean): FieldAction {
    if (!on) return { type: 'stick', on: false, ox: f.down.x, oy: f.down.y, x: 0, y: 0 };
    let x = (f.last.x - f.down.x) / STICK_RADIUS;
    let y = (f.last.y - f.down.y) / STICK_RADIUS;
    const len = Math.hypot(x, y);
    // A finger resting where it came down holds the king still.
    if (len * STICK_RADIUS <= TAP_SLOP) return { type: 'stick', on: true, ox: f.down.x, oy: f.down.y, x: 0, y: 0 };
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { type: 'stick', on: true, ox: f.down.x, oy: f.down.y, x, y };
  }
}

/** The joystick's zone: the lower left of the field. */
export const stickZone = (w: number, h: number) => (x: number, y: number): boolean => x < w * 0.42 && y > h * 0.3;
