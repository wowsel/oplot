import { describe, expect, it } from 'vitest';
import { Press, TAP_MS, TAP_SLOP } from '../../src/input/gestures';

const at = (x: number, y: number, t: number) => ({ x, y, t });

describe('a tap and a drag', () => {
  it('takes a short press that stays in place for a tap', () => {
    const p = new Press(at(100, 100, 0));
    expect(p.move(at(104, 103, 50))).toBeNull();
    expect(p.end(at(104, 103, 120))).toBe('tap');
  });

  it('allows a tap exactly 10 points away and exactly 300 ms long', () => {
    expect(TAP_SLOP).toBe(10);
    expect(TAP_MS).toBe(300);
    expect(new Press(at(0, 0, 0)).end(at(10, 0, 300))).toBe('tap');
    expect(new Press(at(0, 0, 0)).end(at(6, 8, 300))).toBe('tap');
    expect(new Press(at(0, 0, 0)).end(at(10.5, 0, 100))).toBe('drag');
    expect(new Press(at(0, 0, 0)).end(at(0, 0, 301))).toBe('hold');
  });

  it('takes a finger that has left the slop for a drag, even when it comes back', () => {
    const p = new Press(at(100, 100, 0));
    expect(p.move(at(120, 100, 40))).toEqual({ dx: 20, dy: 0 });
    expect(p.isDragging).toBe(true);
    expect(p.move(at(101, 100, 80))).toEqual({ dx: -19, dy: 0 });
    expect(p.end(at(101, 100, 100))).toBe('drag');
  });

  it('gives the whole way covered in the first step of a drag, and the steps after it one by one', () => {
    const p = new Press(at(0, 0, 0));
    expect(p.move(at(5, 0, 10))).toBeNull();
    expect(p.move(at(9, 0, 20))).toBeNull();
    expect(p.move(at(15, 4, 30))).toEqual({ dx: 15, dy: 4 });
    expect(p.move(at(18, 2, 40))).toEqual({ dx: 3, dy: -2 });
    // Together the steps add up to where the finger is.
  });

  it('gives a mouse all the time it wants for a click', () => {
    expect(new Press(at(0, 0, 0), 'mouse').end(at(2, 1, 5000))).toBe('tap');
    expect(new Press(at(0, 0, 0), 'touch').end(at(2, 1, 5000))).toBe('hold');
    expect(new Press(at(0, 0, 0), 'pen').end(at(2, 1, 5000))).toBe('hold');
    expect(new Press(at(0, 0, 0), 'mouse').end(at(30, 1, 100))).toBe('drag');
  });
});
