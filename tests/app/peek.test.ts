import { describe, expect, it } from 'vitest';
import { PEEK_TAP_MS, Peek } from '../../src/app/peek';

describe('the key of the whole land', () => {
  it('held, is a look: out while it is down, back when it is let go', () => {
    const p = new Peek();
    expect(p.down(1000, false)).toBe('out');
    expect(p.up(1000 + PEEK_TAP_MS)).toBe('back');
  });

  it('tapped, is a switch: out on one tap, back on the next', () => {
    const p = new Peek();
    expect(p.down(1000, false)).toBe('out');
    expect(p.up(1000 + PEEK_TAP_MS - 1)).toBeNull();
    expect(p.down(3000, true)).toBe('back');
    expect(p.up(3050)).toBeNull();
    // Holding the key that brings the camera back does not send it out again when let go.
    expect(p.down(5000, true)).toBe('back');
    expect(p.up(9000)).toBeNull();
  });

  it('forgets a key that was down when the keyboard was lost', () => {
    const p = new Peek();
    p.down(1000, false);
    p.reset();
    expect(p.up(5000)).toBeNull();
    expect(p.up(6000)).toBeNull();
  });
});
