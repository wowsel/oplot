import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { createGame, createWorld, forgetFrame, step } from '../../src/sim';
import { TEST_CONTENT } from '../mods/fixtures';
import { WORLD, battle, build, order, run } from './helpers';

describe('step', () => {
  it('counts the steps of the day and starts again when the night begins and when it ends', () => {
    const s = battle();
    step(s, WORLD);
    step(s, WORLD);
    expect(s).toMatchObject({ phase: 'day', tick: 2 });
    order(s, { type: 'startNight' });
    expect(s.tick).toBe(0);
    step(s, WORLD);
    expect(s.tick).toBe(1);
  });

  it('does nothing once the battle is over', () => {
    const s = battle();
    s.phase = 'lost';
    const before = structuredClone(s);
    step(s, WORLD);
    expect(s).toEqual(before);
  });

  it('brings each row of a pack in on its own step', () => {
    const s = battle(4);
    order(s, { type: 'startNight' });
    const all = s.spawns.length;
    step(s, WORLD);
    expect(s.units).toHaveLength(3);                      // the first row is due at once, three abreast
    for (let i = 0; i < 11; i += 1) step(s, WORLD);
    expect(s.units).toHaveLength(4);                      // the second 0.4 s later: the fourth of four
    expect(s.spawns).toHaveLength(all - 4);
  });

  it('lets a limited day run out into the night, with the enemies queued', () => {
    const world = createWorld(TEST_CONTENT, 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['hourglass'] } });
    for (let i = 0; i < 1800; i += 1) step(s, world);
    expect(s).toMatchObject({ phase: 'night', tick: 0 });
    expect(s.spawns).toHaveLength(6);
  });

  it('gives the same night for the same seed and the same commands, and another for another seed', () => {
    const play = (seed: number) => {
      const s = battle(9, 3, WORLD, seed);
      build(s, 'W1:wall', 'R1:goldmine', 'T4:catapult');
      order(s, { type: 'startNight' });
      run(s, 20);
      s.events = [];
      return s;
    };
    expect(play(7)).toEqual(play(7));
    // The seed is the battle's own; a pack's places across the lane do not hang on it.
    expect(play(7).seed).not.toBe(play(8).seed);
    expect(play(7).units.map((u) => u.enemy?.offset)).toEqual(play(8).units.map((u) => u.enemy?.offset));
  });

  it('plays the same night when what is kept between steps is thrown away on every step', () => {
    const play = (forget: boolean) => {
      const world = createWorld(CONTENT, 'greenford');
      const s = battle(7, 1, world);
      build(s, 'W1:wall', 'R1:goldmine', 'T3:arrowtower', 'R2:quarry');
      order(s, { type: 'startNight' }, world);
      for (let i = 0; i < 40 * 30 && s.phase === 'night'; i += 1) {
        if (forget) forgetFrame(world);
        step(s, world);
      }
      return s;
    };
    const kept = play(false);
    expect(kept.buildings.R1.hp).toBe(0);                 // buildings fell on the way, so the ground changed
    expect(play(true)).toEqual(kept);
  });

  it('keeps one step well under four milliseconds with 150 enemies on the field', () => {
    const s = battle(9, 3);
    build(s, 'W1:wall', 'W2:wall', 'W3:wall');
    order(s, { type: 'startNight' });
    const gates = ['west', 'east', 'north'];
    s.spawns = Array.from({ length: 150 }, (_, i) => ({ atTick: 1 + i, gateId: gates[i % 3], enemy: i % 5 === 0 ? 'armored' : 'marauder' }));
    run(s, 6);
    expect(s.units.length).toBe(150);
    const started = performance.now();
    run(s, 10);
    const perStep = (performance.now() - started) / 300;
    expect(perStep).toBeLessThan(4);
  });
});
