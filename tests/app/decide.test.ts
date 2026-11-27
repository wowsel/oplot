import { describe, expect, it } from 'vitest';
import { CONFIRM_AFTER_END_MS, confirmTarget, nextTouch, startsAsTouch } from '../../src/app/decide';

describe('touch screen or desk', () => {
  it('starts as a touch screen only where the main pointer is a finger', () => {
    expect(startsAsTouch({ coarse: true })).toBe(true);
    // A laptop with a touch screen has a mouse for its main pointer: it is a desk until a finger says otherwise.
    expect(startsAsTouch({ coarse: false })).toBe(false);
  });

  it('follows what the player really uses', () => {
    expect(nextTouch(false, 'touch')).toBe(true);
    expect(nextTouch(true, 'mouse')).toBe(false);
    expect(nextTouch(true, 'touch')).toBe(true);
    expect(nextTouch(false, 'mouse')).toBe(false);
  });

  it('is not changed by a pen or by a pointer of no known kind', () => {
    for (const was of [true, false]) {
      expect(nextTouch(was, 'pen')).toBe(was);
      expect(nextTouch(was, '')).toBe(was);
    }
  });
});

describe('Enter and Space in the menus', () => {
  const at = (over: Partial<Parameters<typeof confirmTarget>[0]>) =>
    confirmTarget({ screen: 'battle', paused: false, over: false, sinceEndMs: 0, ...over });

  it('go into battle from the lands', () => {
    expect(at({ screen: 'lands' })).toBe('play');
    // Whatever the battle behind the lands was left as.
    expect(at({ screen: 'lands', paused: true, over: true, sinceEndMs: 10 })).toBe('play');
  });

  it('go on from the pause', () => {
    expect(at({ paused: true })).toBe('resume');
  });

  it('play again from the result, but not in the first moment: the key may still be the last blow of the battle', () => {
    expect(at({ over: true, sinceEndMs: CONFIRM_AFTER_END_MS + 1 })).toBe('again');
    expect(at({ over: true, sinceEndMs: 100 })).toBe('wait');
  });

  it('belong to the battle while it is being played', () => {
    expect(at({})).toBeNull();
  });
});
