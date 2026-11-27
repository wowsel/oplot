import { describe, expect, it } from 'vitest';
import { FieldGestures, STICK_RADIUS, stickZone, type FieldAction } from '../../src/input/gestures';

const at = (x: number, y: number, t: number) => ({ x, y, t });
/** A field of 844 by 390 points: the joystick's zone is its lower left. */
const field = () => new FieldGestures({ inStickZone: stickZone(844, 390) });
const types = (actions: FieldAction[]) => actions.map((a) => a.type);

describe('the joystick\'s zone', () => {
  it('is the lower left of the field', () => {
    const zone = stickZone(844, 390);
    expect(zone(100, 300)).toBe(true);
    expect(zone(340, 130)).toBe(true);
    expect(zone(100, 100)).toBe(false);
    expect(zone(500, 300)).toBe(false);
  });
});

describe('one finger', () => {
  it('is a tap when short and still, in the joystick\'s zone as well as out of it', () => {
    for (const [x, y] of [[100, 300], [600, 200]]) {
      const g = field();
      g.down(1, at(x, y, 0), 'touch');
      expect(g.move(1, at(x + 3, y + 2, 60))).toEqual([]);
      expect(g.up(1, at(x + 3, y + 2, 120))).toEqual([{ type: 'tap', x: x + 3, y: y + 2 }]);
    }
  });

  it('is the joystick when it comes down in the zone and moves', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    expect(g.move(1, at(105, 300, 20))).toEqual([]);
    const [a] = g.move(1, at(100 + STICK_RADIUS / 2, 300, 40));
    expect(a).toEqual({ type: 'stick', on: true, ox: 100, oy: 300, x: 0.5, y: 0 });
    expect(g.stickId).toBe(1);
  });

  it('pushes the joystick no further than all the way', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    const [a] = g.move(1, at(100 + 300, 300 - 400, 40));
    expect(a.type).toBe('stick');
    if (a.type !== 'stick') return;
    expect(Math.hypot(a.x, a.y)).toBeCloseTo(1, 9);
    expect(a.x).toBeCloseTo(0.6, 9);
    expect(a.y).toBeCloseTo(-0.8, 9);
  });

  it('holds the king still when the finger comes back to where it started', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    g.move(1, at(140, 300, 40));
    expect(g.move(1, at(104, 301, 80))).toEqual([{ type: 'stick', on: true, ox: 100, oy: 300, x: 0, y: 0 }]);
  });

  it('lets the joystick go when lifted, and is no tap then', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    g.move(1, at(150, 300, 40));
    expect(g.up(1, at(150, 300, 500))).toEqual([{ type: 'stick', on: false, ox: 100, oy: 300, x: 0, y: 0 }]);
    expect(g.stickId).toBeNull();
  });

  it('is the joystick, at rest, when it stays in the zone longer than a tap', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    expect(g.move(1, at(101, 300, 400))).toEqual([{ type: 'stick', on: true, ox: 100, oy: 300, x: 0, y: 0 }]);
    expect(types(g.up(1, at(101, 300, 600)))).toEqual(['stick']);
  });

  it('drags the field when it comes down outside the zone', () => {
    const g = field();
    g.down(1, at(600, 200, 0), 'touch');
    expect(g.move(1, at(605, 200, 20))).toEqual([]);
    expect(g.move(1, at(630, 210, 40))).toEqual([{ type: 'pan', dx: 30, dy: 10 }]);
    expect(g.move(1, at(640, 205, 60))).toEqual([{ type: 'pan', dx: 10, dy: -5 }]);
    expect(g.up(1, at(640, 205, 80))).toEqual([]);
  });

  it('is neither a tap nor anything else when held still outside the zone', () => {
    const g = field();
    g.down(1, at(600, 200, 0), 'touch');
    expect(g.up(1, at(600, 200, 800))).toEqual([]);
  });

  it('of a mouse never is the joystick, and may click as slowly as it likes', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'mouse');
    expect(g.stickId).toBeNull();
    expect(g.move(1, at(140, 300, 30))).toEqual([{ type: 'pan', dx: 40, dy: 0 }]);
    g.up(1, at(140, 300, 60));
    g.down(1, at(100, 300, 100), 'mouse');
    expect(g.up(1, at(100, 300, 5000))).toEqual([{ type: 'tap', x: 100, y: 300 }]);
  });
});

describe('two fingers', () => {
  it('pinch the field: closer together zooms out, about the point between them', () => {
    const g = field();
    g.down(1, at(500, 200, 0), 'touch');
    g.down(2, at(700, 200, 10), 'touch');
    const [a] = g.move(2, at(600, 200, 30));
    expect(a).toEqual({ type: 'pinch', factor: 0.5, x: 550, y: 200, dx: -50, dy: 0 });
    const [b] = g.move(1, at(450, 200, 50));
    expect(b.type).toBe('pinch');
    if (b.type === 'pinch') expect(b.factor).toBeCloseTo(1.5, 9);
  });

  it('drag the field together without changing the scale', () => {
    const g = field();
    g.down(1, at(500, 200, 0), 'touch');
    g.down(2, at(700, 200, 10), 'touch');
    const a = g.move(1, at(500, 240, 30))[0];
    const b = g.move(2, at(700, 240, 40))[0];
    expect(a.type === 'pinch' && b.type === 'pinch').toBe(true);
    if (a.type !== 'pinch' || b.type !== 'pinch') return;
    expect(a.dy + b.dy).toBeCloseTo(40, 9);
    expect(a.factor * b.factor).toBeCloseTo(1, 9);
  });

  it('are never taps, even when both are short and still', () => {
    const g = field();
    g.down(1, at(500, 200, 0), 'touch');
    g.down(2, at(700, 200, 10), 'touch');
    expect(g.up(2, at(700, 200, 60))).toEqual([]);
    expect(g.up(1, at(500, 200, 80))).toEqual([]);
  });

  it('can be the joystick and a tap at once: the tap is an order or a card', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    g.move(1, at(150, 300, 40));
    g.down(2, at(600, 150, 100), 'touch');
    expect(g.up(2, at(601, 150, 180))).toEqual([{ type: 'tap', x: 601, y: 150 }]);
    // The joystick is still held.
    expect(g.move(1, at(152, 300, 200))[0]).toMatchObject({ type: 'stick', on: true });
  });

  it('can be the joystick and a drag at once', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    g.move(1, at(150, 300, 40));
    g.down(2, at(600, 150, 100), 'touch');
    expect(g.move(2, at(560, 150, 140))).toEqual([{ type: 'pan', dx: -40, dy: 0 }]);
  });

  it('pinch even when the first of them came down in the joystick\'s zone and has not moved yet', () => {
    const g = field();
    g.down(1, at(200, 250, 0), 'touch');
    g.down(2, at(600, 150, 40), 'touch');
    expect(g.stickId).toBeNull();
    const [a] = g.move(2, at(500, 175, 80));
    expect(a.type).toBe('pinch');
    // The first finger is no joystick now, whatever it does: the king does not walk.
    expect(types(g.move(1, at(260, 240, 120)))).toEqual(['pinch']);
    expect(g.up(1, at(260, 240, 200))).toEqual([]);
    expect(g.up(2, at(500, 175, 220))).toEqual([]);
  });

  it('pinch with both in the joystick\'s zone, the second down before the first has moved', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    g.down(2, at(300, 200, 30), 'touch');
    expect(g.stickId).toBeNull();
    expect(types(g.move(1, at(140, 280, 60)))).toEqual(['pinch']);
  });

  it('leave a joystick that is already held alone: resting under a thumb counts as held', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    // Held still for longer than a tap: it is the joystick, at rest.
    expect(types(g.move(1, at(101, 300, 400)))).toEqual(['stick']);
    g.down(2, at(600, 150, 500), 'touch');
    expect(g.stickId).toBe(1);
    expect(types(g.move(2, at(560, 150, 540)))).toEqual(['pan']);
  });

  it('give only one joystick: a second finger in the zone drags', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    g.move(1, at(150, 300, 40));
    g.down(2, at(200, 320, 100), 'touch');
    expect(g.stickId).toBe(1);
    expect(types(g.move(2, at(240, 320, 140)))).toEqual(['pan']);
  });
});

describe('fingers that are lost', () => {
  it('let the joystick go when the touch is cancelled', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    g.move(1, at(150, 300, 40));
    expect(g.cancel(1)).toEqual([{ type: 'stick', on: false, ox: 100, oy: 300, x: 0, y: 0 }]);
    expect(g.cancel(1)).toEqual([]);
  });

  it('let everything go when the window loses the touches', () => {
    const g = field();
    g.down(1, at(100, 300, 0), 'touch');
    g.move(1, at(150, 300, 40));
    g.down(2, at(600, 150, 100), 'touch');
    expect(types(g.reset())).toEqual(['stick']);
    expect(g.stickId).toBeNull();
    expect(g.move(2, at(500, 150, 200))).toEqual([]);
  });

  it('ignore a finger they never saw come down', () => {
    const g = field();
    expect(g.move(7, at(1, 1, 1))).toEqual([]);
    expect(g.up(7, at(1, 1, 1))).toEqual([]);
  });
});
