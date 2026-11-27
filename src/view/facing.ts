/**
 * Which way a figure looks. The pictures have two sides only, left and right. A unit that attacks
 * looks at what it attacks, from the draw-back through the blow and a moment after; a unit that
 * walks looks where it goes, and does not turn about for a small step aside; a soldier standing at
 * his post looks out from the castle, where the enemy comes from.
 */

export interface FacePoint { x: number; y: number }

export interface FaceMemory {
  left: boolean;
  /** Until when the facing of an attack is held, in the scene's milliseconds. */
  heldUntil: number;
  /** For how many frames on end the unit has gone the other way than it looks. */
  against: number;
}

/** A facing set by an attack is held this long after it. */
export const FACE_HOLD_MS = 300;
/** A target less than this far to one side (cells) is straight above or below: the facing stays as it was. */
export const FACE_DEAD = 0.12;
/** A step across of at least this much (cells a step of the battle), for this many frames on end, turns a walking unit about. */
export const TURN_STEP = 0.006;
export const TURN_FRAMES = 3;

export const newFace = (left: boolean): FaceMemory => ({ left, heldUntil: 0, against: 0 });

/** The nearest point of a footprint to a point: what a unit that strikes a building looks at. */
export function nearestOn(r: { x: number; y: number; w: number; h: number }, from: FacePoint): FacePoint {
  return { x: Math.min(r.x + r.w, Math.max(r.x, from.x)), y: Math.min(r.y + r.h, Math.max(r.y, from.y)) };
}

/** Turns the unit to a point and holds it so: an attack, known from the state or from an event. */
export function faceTo(mem: FaceMemory, now: number, fromX: number, toX: number): void {
  const dx = toX - fromX;
  if (Math.abs(dx) >= FACE_DEAD) mem.left = dx < 0;
  mem.heldUntil = now + FACE_HOLD_MS;
  mem.against = 0;
}

export interface FaceInput {
  now: number;
  x: number;
  /** How far across the unit went on the latest step of the battle; 0 when it did not walk. */
  stepX: number;
  walking: boolean;
  /** What the unit attacks now, when the state says it stands at its target and strikes. */
  target: FacePoint | null;
  /** The side a unit with nothing to do looks to: true for left; null leaves it as it is. */
  idleLeft: boolean | null;
}

/** The facing for this frame; `mem` is kept from frame to frame. */
export function facing(mem: FaceMemory, f: FaceInput): boolean {
  if (f.target) {
    faceTo(mem, f.now, f.x, f.target.x);
    return mem.left;
  }
  if (f.now < mem.heldUntil) return mem.left;
  if (f.walking) {
    const other = Math.abs(f.stepX) > TURN_STEP && (f.stepX < 0) !== mem.left;
    mem.against = other ? mem.against + 1 : 0;
    if (mem.against >= TURN_FRAMES) {
      mem.left = f.stepX < 0;
      mem.against = 0;
    }
    return mem.left;
  }
  mem.against = 0;
  if (f.idleLeft !== null) mem.left = f.idleLeft;
  return mem.left;
}

/** The king's facing must be this far to one side (of 1) to turn his picture: straight up or down leaves it. */
export const KING_FACE_DEAD = 0.25;

/**
 * The king's facing for this frame. He looks where he faces in the battle — where he walks — but
 * while a blow lasts he looks at whom he struck, even walking the other way.
 */
export function kingFacing(mem: FaceMemory, now: number, faceX: number): boolean {
  if (now < mem.heldUntil) return mem.left;
  if (Math.abs(faceX) > KING_FACE_DEAD) mem.left = faceX < 0;
  return mem.left;
}
