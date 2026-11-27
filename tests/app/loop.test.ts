import { describe, expect, it } from 'vitest';
import { MAX_STEPS_PER_FRAME, STEP_MS, createFrameTimer, createStepClock } from '../../src/app/loop';

describe('the fixed step', () => {
  it('steps 30 times a second', () => {
    expect(STEP_MS).toBeCloseTo(33.333, 3);
    const clock = createStepClock();
    let steps = 0;
    for (let i = 0; i < 60; i += 1) steps += clock.advance(1000 / 60).steps;
    expect(steps).toBe(30);
  });

  it('makes a step every other frame at 60 frames a second, and tells how far the picture is between steps', () => {
    const clock = createStepClock();
    const a = clock.advance(1000 / 60);
    expect(a.steps).toBe(0);
    expect(a.alpha).toBeCloseTo(0.5, 9);
    const b = clock.advance(1000 / 60);
    expect(b.steps).toBe(1);
    expect(b.alpha).toBeCloseTo(0, 9);
  });

  it('keeps alpha within 0 and 1', () => {
    const clock = createStepClock();
    for (const dt of [1, 7, 16.7, 33, 40, 90, 120, 3, 500]) {
      const { alpha } = clock.advance(dt);
      expect(alpha).toBeGreaterThanOrEqual(0);
      expect(alpha).toBeLessThan(1);
    }
  });

  it('makes no more than 8 steps in a frame and drops the rest of the lag', () => {
    expect(MAX_STEPS_PER_FRAME).toBe(8);
    const clock = createStepClock();
    expect(clock.advance(5000)).toEqual({ steps: 8, alpha: 0 });
    // Nothing is left over to catch up with.
    expect(clock.advance(STEP_MS / 2).steps).toBe(0);
    expect(clock.advance(STEP_MS * 8 + 1).steps).toBe(8);
  });

  it('keeps real time at 10 and at 5 frames a second, at the plain speed and at the faster ones', () => {
    for (const [fps, speed] of [[10, 1], [5, 1], [10, 2], [5, 2], [11, 4]] as const) {
      const clock = createStepClock();
      let steps = 0;
      for (let i = 0; i < fps * 10; i += 1) steps += clock.advance(1000 / fps, { speed }).steps;
      expect(Math.abs(steps - 300 * speed)).toBeLessThanOrEqual(1);
    }
  });

  it('after a stall of ten seconds makes one frame\'s cap of steps and no more', () => {
    const clock = createStepClock();
    let steps = clock.advance(10_000).steps;
    for (let i = 0; i < 60; i += 1) steps += clock.advance(1000 / 60).steps;
    expect(steps).toBe(8 + 30);
  });

  it('counts the real time between frames: nothing on the first, nothing after a reset, never less than nothing', () => {
    const timer = createFrameTimer();
    expect(timer.since(1000)).toBe(0);
    expect(timer.since(1091)).toBe(91);
    expect(timer.since(1080)).toBe(0);
    timer.reset();
    expect(timer.since(9000)).toBe(0);
    expect(timer.since(9016)).toBe(16);
  });

  it('makes exactly as many steps as fit when that is 8 or fewer, and keeps the remainder', () => {
    const clock = createStepClock();
    const a = clock.advance(STEP_MS * 4.5);
    expect(a.steps).toBe(4);
    expect(a.alpha).toBeCloseTo(0.5, 9);
    expect(clock.advance(STEP_MS * 0.5 + 0.001).steps).toBe(1);
  });

  it('stands still while paused, and gathers no time', () => {
    const clock = createStepClock();
    clock.advance(STEP_MS * 1.25);
    const frozen = clock.advance(10_000, { paused: true });
    expect(frozen.steps).toBe(0);
    expect(frozen.alpha).toBeCloseTo(0.25, 9);
    expect(clock.advance(10_000, { paused: true })).toEqual(frozen);
    // After the pause the battle goes on from where it stopped, not a pause's worth ahead.
    expect(clock.advance(STEP_MS * 0.5).steps).toBe(0);
    expect(clock.advance(STEP_MS * 0.5).steps).toBe(1);
  });

  it('forgets what it gathered when reset', () => {
    const clock = createStepClock();
    clock.advance(STEP_MS * 0.9);
    clock.reset();
    expect(clock.advance(STEP_MS * 0.2).steps).toBe(0);
    expect(clock.advance(STEP_MS * 0.7).steps).toBe(0);
    expect(clock.advance(STEP_MS * 0.2).steps).toBe(1);
  });

  it('shows the state as it is before the first step and after a reset', () => {
    const clock = createStepClock();
    expect(clock.advance(0, { paused: true }).alpha).toBe(1);
    clock.advance(STEP_MS * 1.5);
    clock.reset();
    expect(clock.advance(0, { paused: true }).alpha).toBe(1);
  });

  it('plays faster on request, with as many more steps allowed per frame', () => {
    const clock = createStepClock();
    expect(clock.advance(STEP_MS, { speed: 4 }).steps).toBe(4);
    expect(clock.advance(10_000, { speed: 4 }).steps).toBe(32);
  });

  it('takes a bad time for no time', () => {
    const clock = createStepClock();
    expect(clock.advance(Number.NaN).steps).toBe(0);
    expect(clock.advance(-50).steps).toBe(0);
    expect(clock.advance(Infinity).steps).toBe(0);
  });
});
