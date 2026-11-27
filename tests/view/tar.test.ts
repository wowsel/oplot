import { describe, expect, it } from 'vitest';
import { FLIGHT_MS, PUDDLES_MAX, PUDDLE_MS, THROW_EVERY_TICKS, THROW_LATE_TICKS, TarShow, tarThrowsIn, type TarTower } from '../../src/view/tar';
import type { GameState, UnitState, World } from '../../src/sim';

const enemy = (id: number, x: number): UnitState => ({ id, x, y: 5, hp: 10, side: 'enemy', effects: [] } as unknown as UnitState);
const tower = (spotId: string, burning: UnitState[]): TarTower => ({ spotId, x: 4, y: 6, top: 1, radius: 3, tarred: burning, burning, active: burning.length > 0, fire: true });

describe('the throws of the tar towers', () => {
  it('a tower with someone in its tar throws once a beat, at each of them in turn', () => {
    const t = [tower('T1', [enemy(1, 3), enemy(2, 4), enemy(3, 5)])];
    let once = 0;
    for (let tick = 1; tick <= THROW_EVERY_TICKS; tick += 1) once += tarThrowsIn(t, tick, tick).length;
    expect(once).toBe(1);
    const at: number[] = [];
    for (let beat = 0; beat < 6; beat += 1) {
      const from = 1 + beat * THROW_EVERY_TICKS;
      for (let tick = from; tick < from + THROW_EVERY_TICKS; tick += 1) at.push(...tarThrowsIn(t, tick, tick).map((th) => th.unitId));
    }
    expect(at).toHaveLength(6);
    expect(new Set(at.slice(0, 3)).size).toBe(3);
    expect(at.slice(3)).toEqual(at.slice(0, 3));
  });

  it('a tower with nobody in its tar throws nothing', () => {
    expect(tarThrowsIn([tower('T1', [])], 1, 10 * THROW_EVERY_TICKS)).toEqual([]);
  });

  it('the same steps give the same throws, whatever frames they were asked in', () => {
    const t = [tower('T1', [enemy(1, 3), enemy(2, 4)]), tower('T2', [enemy(7, 9)])];
    const whole: string[] = [];
    for (let tick = 1; tick <= 400; tick += 1) whole.push(...tarThrowsIn(t, tick, tick).map((th) => `${th.tick}:${th.spotId}>${th.unitId}`));
    const inFrames: string[] = [];
    for (let from = 1; from <= 400; from += 7) inFrames.push(...tarThrowsIn(t, from, Math.min(400, from + 6)).map((th) => `${th.tick}:${th.spotId}>${th.unitId}`));
    expect(inFrames.sort()).toEqual(whole.sort());
    expect(whole.length).toBeGreaterThan(15);
  });

  it('towers side by side do not throw as one, and of a long gap only the last steps count', () => {
    const many = Array.from({ length: 8 }, (_, i) => tower(`T${i}`, [enemy(i + 1, i)]));
    const ticks = new Set<number>();
    for (let tick = 1; tick <= THROW_EVERY_TICKS; tick += 1) for (const th of tarThrowsIn(many, tick, tick)) ticks.add(th.tick);
    expect(ticks.size).toBeGreaterThan(1);
    const late = tarThrowsIn(many, 1, 50 * THROW_EVERY_TICKS);
    expect(late.length).toBeLessThan(8);
    for (const th of late) expect(th.tick).toBeGreaterThan(50 * THROW_EVERY_TICKS - THROW_LATE_TICKS);
  });
});

describe('what of the tar is on the screen', () => {
  /** A show fed throws by hand: many towers, so that the puddles come thick. */
  class Fed extends TarShow {
    feed(n: number, now: number): void {
      for (let i = 0; i < n; i += 1) this.globs.push({ x0: 0, y0: 0, up: 1, x1: i, y1: 5, t0: now, unitId: i + 1 });
    }
  }
  const state = (tick: number) => ({ tick, day: 1, phase: 'day', units: [], buildings: {} } as unknown as GameState);
  const world = {} as World;

  it('the puddles never pass their cap, the oldest giving way, and fade in their time', () => {
    const show = new Fed();
    let now = 1000;
    show.update(state(1), world, [], now, true);
    for (let i = 0; i < 6; i += 1) {
      show.feed(5, now);
      now += FLIGHT_MS + 1;
      show.update(state(2 + i), world, [], now, true);
      expect(show.puddles.length).toBeLessThanOrEqual(PUDDLES_MAX);
    }
    expect(show.puddles.length).toBe(PUDDLES_MAX);
    expect(show.landed).toBe(30);
    show.update(state(20), world, [], now + PUDDLE_MS + 1, true);
    expect(show.puddles).toHaveLength(0);
  });

  it('the lighter picture lands its globs in bursts and leaves no puddles', () => {
    const show = new Fed();
    show.update(state(1), world, [], 1000, false);
    show.feed(4, 1000);
    show.update(state(2), world, [], 1000 + FLIGHT_MS + 1, false);
    expect(show.splashes).toHaveLength(4);
    expect(show.puddles).toHaveLength(0);
    expect(show.drips).toHaveLength(0);
  });
});
