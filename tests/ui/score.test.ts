import { describe, expect, it } from 'vitest';
import { battleParts, nightLoss, timesOf } from '../../src/ui/score';

/** A night as the game scores it under a multiplier: the points left after the penalties, times it, rounded. */
const night = (held: number, fall: number, building: number, pct: number) => ({
  score: Math.round((Math.max(0, held - fall - building) * (100 + pct)) / 100),
  held, kingFalls: fall / 100, fallPenalty: fall, buildingsLost: building / 50, buildingPenalty: building,
});

describe('what a night lost, under a multiplier', () => {
  it('1000 − 100 at ×1,3: the loss is the penalty, not held − score', () => {
    const n = night(1000, 100, 0, 30);
    expect(n.score).toBe(1170);
    expect(nightLoss(n)).toBe(100);
    expect(n.held - n.score).toBeLessThan(0);
  });
  it('600 − 300 at ×1,6', () => {
    const n = night(600, 200, 100, 60);
    expect(n.score).toBe(480);
    expect(nightLoss(n)).toBe(300);
  });
  it('a battle: what was held and what the penalties took, before the multiplier', () => {
    expect(battleParts([night(1000, 100, 0, 30), night(600, 200, 100, 30)])).toEqual({ held: 1600, penalties: 400 });
  });
  it('the multiplier in the player\'s words', () => {
    expect(timesOf(60)).toBe('×1,6');
    expect(timesOf(130)).toBe('×2,3');
    expect(timesOf(0)).toBe('×1');
  });
});
