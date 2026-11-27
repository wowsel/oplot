import { describe, expect, it } from 'vitest';
import { addTimer, drainEvents, endNight, fromSave, tickDay, tickTimers, toSave } from '../../src/sim';
import { TEST_CONTENT, accept, game, quietNight, world } from './fixtures';

describe('timers', () => {
  it('can be started only at night and only for a whole number of steps', () => {
    const s = game(['echo']);
    expect(() => addTimer(s, 'echo', 5)).toThrow(/addTimer called during day/);
    accept(s, { type: 'startNight' });
    expect(() => addTimer(s, 'echo', 0)).toThrow(/bad number of ticks/);
    expect(() => addTimer(s, 'echo', 1.5)).toThrow(/bad number of ticks/);
  });

  it('call their modifier on the step they run out, in the order they were started', () => {
    const s = game(['echo']);
    accept(s, { type: 'startNight' });
    addTimer(s, 'echo', 3, 'slow');
    addTimer(s, 'echo', 2, 'first');
    addTimer(s, 'echo', 2, 'second');
    tickTimers(s, world);
    expect(s.modState.echo).toEqual([]);
    tickTimers(s, world);
    expect(s.modState.echo).toEqual(['first', 'second']);
    tickTimers(s, world);
    expect(s.modState.echo).toEqual(['first', 'second', 'slow']);
    expect(s.timers).toEqual([]);
  });

  it('let a modifier start another timer from its handler', () => {
    const s = game(['echo']);
    accept(s, { type: 'startNight' });
    addTimer(s, 'echo', 1, 'again');
    tickTimers(s, world);
    expect(s.timers).toEqual([{ modId: 'echo', ticksLeft: 2, data: 'follow-up' }]);
    tickTimers(s, world);
    tickTimers(s, world);
    expect(s.modState.echo).toEqual(['again', 'follow-up']);
  });

  it('are dropped quietly when nobody answers for them', () => {
    const s = game(['masons']);
    accept(s, { type: 'startNight' });
    addTimer(s, 'masons', 1);
    addTimer(s, 'constructor', 1);
    tickTimers(s, world);
    expect(s.timers).toEqual([]);
  });

  it('do not outlive the night', () => {
    const s = game(['echo']);
    accept(s, { type: 'startNight' });
    addTimer(s, 'echo', 100);
    endNight(s, world);
    expect(s.timers).toEqual([]);
  });
});

describe('a limited day', () => {
  it('does not exist without a modifier: stepping the day changes nothing', () => {
    const s = game();
    expect(s.dayTicksLeft).toBeNull();
    const before = structuredClone(s);
    tickDay(s, world);
    expect(s).toEqual(before);
  });

  it('counts down and starts the night by itself', () => {
    const s = game([], ['hourglass']);
    expect(s.dayTicksLeft).toBe(1800);
    for (let i = 0; i < 1799; i += 1) tickDay(s, world);
    expect(s).toMatchObject({ phase: 'day', dayTicksLeft: 1 });
    drainEvents(s);
    tickDay(s, world);
    expect(s).toMatchObject({ phase: 'night', dayTicksLeft: null });
    expect(drainEvents(s)).toEqual([{ type: 'nightStarted', day: 1 }]);
    tickDay(s, world);
    expect(s.phase).toBe('night');
  });

  it('starts again every morning', () => {
    const s = game([], ['hourglass']);
    quietNight(s);
    expect(s.dayTicksLeft).toBe(1800);
  });

  it('is saved where it stopped, and a save is refused when the countdown does not fit the loadout', () => {
    const s = game([], ['hourglass']);
    for (let i = 0; i < 300; i += 1) tickDay(s, world);
    const save = JSON.parse(JSON.stringify(toSave(s, world))) as Record<string, any>;
    expect(fromSave(save, TEST_CONTENT)!.dayTicksLeft).toBe(1500);
    expect(fromSave({ ...save, dayTicksLeft: null }, TEST_CONTENT)).toBeNull();
    expect(fromSave({ ...save, dayTicksLeft: 0 }, TEST_CONTENT)).toBeNull();
    // A countdown longer than the limit is cut to it: the limit is a balance number and may get shorter.
    expect(fromSave({ ...save, dayTicksLeft: 5000 }, TEST_CONTENT)!.dayTicksLeft).toBe(1800);
    expect(fromSave({ ...save, loadout: { perks: [], mutations: [] } }, TEST_CONTENT)).toBeNull();
  });
});
