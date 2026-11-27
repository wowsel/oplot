import { describe, expect, it } from 'vitest';
import { FACE_HOLD_MS, TURN_FRAMES, faceTo, facing, kingFacing, nearestOn, newFace } from '../../src/view/facing';

const still = { now: 0, x: 10, stepX: 0, walking: false, target: null, idleLeft: null };

describe('which way a figure looks', () => {
  it('looks at what it attacks, on either side, whatever way it came', () => {
    const m = newFace(false);
    expect(facing(m, { ...still, target: { x: 7, y: 10 } })).toBe(true);
    expect(facing(m, { ...still, target: { x: 13, y: 4 } })).toBe(false);
    // An archer who walked right and now shoots left turns to the target, not his back.
    const archer = newFace(false);
    expect(facing(archer, { ...still, walking: true, stepX: 0.05, target: { x: 4, y: 10 } })).toBe(true);
  });

  it('keeps its side for a target straight above or below', () => {
    const m = newFace(true);
    expect(facing(m, { ...still, target: { x: 10.05, y: 3 } })).toBe(true);
    const r = newFace(false);
    expect(facing(r, { ...still, target: { x: 9.95, y: 14 } })).toBe(false);
  });

  it('holds the facing of an attack for a moment after it, against walking and against idling', () => {
    const m = newFace(false);
    facing(m, { ...still, now: 1000, target: { x: 5, y: 10 } });
    expect(facing(m, { ...still, now: 1000 + FACE_HOLD_MS - 1, walking: true, stepX: 0.05 })).toBe(true);
    expect(facing(m, { ...still, now: 1000 + FACE_HOLD_MS - 1, idleLeft: false })).toBe(true);
    expect(facing(m, { ...still, now: 1000 + FACE_HOLD_MS + 1, idleLeft: false })).toBe(false);
  });

  it('is turned by an event of a blow or a shot as by the state', () => {
    const m = newFace(false);
    faceTo(m, 500, 10, 6);
    expect(m.left).toBe(true);
    expect(facing(m, { ...still, now: 600, idleLeft: false })).toBe(true);
    faceTo(m, 700, 10, 10.02);
    expect(m.left).toBe(true);
  });

  it('looks where it walks, and does not turn about for a step aside', () => {
    const m = newFace(false);
    const walk = (stepX: number) => facing(m, { ...still, now: 5000, walking: true, stepX });
    expect(walk(0.05)).toBe(false);
    // A jitter to the left for a frame or two, a tiny drift: no turn.
    expect(walk(-0.05)).toBe(false);
    expect(walk(0.05)).toBe(false);
    for (let i = 0; i < 20; i += 1) expect(walk(-0.003)).toBe(false);
    // A real turn: the other way for several frames on end.
    for (let i = 0; i < TURN_FRAMES - 1; i += 1) expect(walk(-0.05)).toBe(false);
    expect(walk(-0.05)).toBe(true);
  });

  it('looks out to where the enemy comes from when it stands with nothing to do, and otherwise stays as it was', () => {
    const m = newFace(false);
    expect(facing(m, { ...still, now: 9000, idleLeft: true })).toBe(true);
    expect(facing(m, { ...still, now: 9000, idleLeft: null })).toBe(true);
  });

  it('looks at the nearest point of a building it strikes: either side of a wide wall', () => {
    const wall = { x: 14, y: 5, w: 3, h: 1 };
    expect(nearestOn(wall, { x: 12, y: 5.5 })).toEqual({ x: 14, y: 5.5 });
    expect(nearestOn(wall, { x: 18.5, y: 5.5 })).toEqual({ x: 17, y: 5.5 });
    // Under the middle of it: straight above, so the facing stays.
    expect(nearestOn(wall, { x: 15.5, y: 7 })).toEqual({ x: 15.5, y: 6 });
    const west = newFace(false), east = newFace(true);
    expect(facing(west, { ...still, x: 18.5, target: nearestOn(wall, { x: 18.5, y: 5.5 }) })).toBe(true);
    expect(facing(east, { ...still, x: 12, target: nearestOn(wall, { x: 12, y: 5.5 }) })).toBe(false);
  });
});

describe('which way the king looks', () => {
  it('looks where he walks, and straight up or down leaves him as he was', () => {
    const m = newFace(false);
    expect(kingFacing(m, 0, -1)).toBe(true);
    expect(kingFacing(m, 10, 0.1)).toBe(true);
    expect(kingFacing(m, 20, 0.9)).toBe(false);
  });

  it('looks at whom he strikes while the blow lasts, though he walks the other way, and then where he walks again', () => {
    const m = newFace(false);
    // He walks to the right and strikes an enemy on his left.
    faceTo(m, 1000, 10, 9);
    expect(kingFacing(m, 1000, 1)).toBe(true);
    expect(kingFacing(m, 1000 + FACE_HOLD_MS - 1, 1)).toBe(true);
    expect(kingFacing(m, 1000 + FACE_HOLD_MS, 1)).toBe(false);
  });
});
