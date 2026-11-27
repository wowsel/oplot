import { describe, expect, it } from 'vitest';
import { HIT_STOP_EVERY_MS, HIT_STOP_MS, HitStop, kingLanded } from '../../src/app/hitstop';
import type { GameEvent } from '../../src/sim';

describe('the breath of the king\'s blow', () => {
  it('is taken when the king strikes someone, not when he strikes the air or another strikes', () => {
    const struck = (unitId: number, targetIds: number[]): GameEvent => ({ type: 'unitStruck', unitId, targetIds });
    expect(kingLanded([struck(0, [7])], 0)).toBe(true);
    expect(kingLanded([struck(0, [])], 0)).toBe(false);
    expect(kingLanded([struck(5, [0])], 0)).toBe(false);
    expect(kingLanded([{ type: 'nightStarted', day: 1 }], 0)).toBe(false);
  });

  it('holds the battle for a moment, between 40 and 60 ms', () => {
    const stop = new HitStop();
    expect(HIT_STOP_MS).toBeGreaterThanOrEqual(40);
    expect(HIT_STOP_MS).toBeLessThanOrEqual(60);
    expect(stop.holds(1000)).toBe(false);
    stop.hit(1000, true);
    expect(stop.holds(1000)).toBe(true);
    expect(stop.holds(1000 + HIT_STOP_MS - 1)).toBe(true);
    expect(stop.holds(1000 + HIT_STOP_MS)).toBe(false);
  });

  it('does not hold again sooner than a quarter of a second after', () => {
    const stop = new HitStop();
    stop.hit(1000, true);
    stop.hit(1000 + HIT_STOP_EVERY_MS - 1, true);
    expect(stop.holds(1000 + HIT_STOP_EVERY_MS - 1)).toBe(false);
    stop.hit(1000 + HIT_STOP_EVERY_MS, true);
    expect(stop.holds(1000 + HIT_STOP_EVERY_MS + 1)).toBe(true);
  });

  it('never holds where it is not allowed: a hurried night, the developer\'s speed, a battle not drawn', () => {
    const stop = new HitStop();
    stop.hit(1000, false);
    expect(stop.holds(1001)).toBe(false);
    // And a refused one does not push the next one back.
    stop.hit(1010, true);
    expect(stop.holds(1011)).toBe(true);
    stop.reset();
    expect(stop.holds(1011)).toBe(false);
  });
});
