import { describe, expect, it } from 'vitest';
import { STEP_MS, paceOf, sheetFrame, startOnEvent, startOnState } from '../../src/view/strike';

const sheet = { frames: 10, fps: 20, hit: 6 };

describe('the pace of a blow', () => {
  it('plays a sheet at its own speed when it fits the time between blows', () => {
    const p = paceOf(sheet, 1500);
    expect(p.fps).toBe(20);
    expect(p.durationMs).toBe(500);
    expect(p.hitMs).toBe(300);
  });

  it('hurries a sheet that would last longer than nine tenths of the time between blows', () => {
    const p = paceOf(sheet, 400);
    expect(p.durationMs).toBeCloseTo(360);
    expect(p.fps).toBeCloseTo(10 / 0.36);
    expect(p.hitMs).toBeCloseTo(216);
  });
});

describe('when a blow begins', () => {
  const pace = paceOf(sheet, 1500);

  it('begins so that its blow lands on the step the blow is dealt', () => {
    // 4 steps to the blow: the sheet starts with as much of it played as is due before the blow.
    const at = startOnState({ attacking: true, cooldown: 4 }, pace);
    expect(at).toBeCloseTo(pace.hitMs - 4 * STEP_MS);
    expect(sheetFrame(pace, at!)).toBe(Math.floor((at! / 1000) * pace.fps));
    // And at the step of the blow it shows the frame of the blow.
    expect(sheetFrame(pace, at! + 4 * STEP_MS)).toBe(sheet.hit);
  });

  it('does not begin too early, nor for a unit that is not at its target', () => {
    expect(startOnState({ attacking: true, cooldown: 40 }, pace)).toBeNull();
    expect(startOnState({ attacking: false, cooldown: 2 }, pace)).toBeNull();
  });

  it('jumps to the blow itself when the blow came without warning', () => {
    expect(startOnEvent(pace)).toBe(pace.hitMs);
    expect(sheetFrame(pace, startOnEvent(pace))).toBe(sheet.hit);
  });

  it('ends when the sheet is played out', () => {
    expect(sheetFrame(pace, pace.durationMs - 1)).toBe(9);
    expect(sheetFrame(pace, pace.durationMs)).toBeNull();
  });
});
