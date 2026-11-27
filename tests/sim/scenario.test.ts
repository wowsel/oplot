import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { CASTLE_SPOT, damageBuilding, endNight, fromSave, toSave, type Command } from '../../src/sim';
import { HIT, WORLD, accept, newGame } from '../helpers';

/** What the player does each day, and what the night breaks. */
const DAYS: { build: Command[]; hits?: [string, number][]; goldAfterMorning: number }[] = [
  // Day 1: 12 gold. Windmill 6, bowmen 5 → 1. Morning: castle 3 + mill 2.
  { build: [{ type: 'build', spotId: 'M1', variantId: 'windmill' }, { type: 'build', spotId: 'BA1', variantId: 'bowmen' }], goldAfterMorning: 6 },
  // Day 2: tower 4 → 2. Morning: +5.
  { build: [{ type: 'build', spotId: 'T1', variantId: 'arrowtower' }], goldAfterMorning: 7 },
  // Day 3: granary 6 → 1. Morning: 3 + 2 + 0.
  { build: [{ type: 'build', spotId: 'M2', variantId: 'granary' }], goldAfterMorning: 6 },
  // Day 4: wall 2, wall 2 → 2. Morning: 3 + 2 + 1.
  { build: [{ type: 'build', spotId: 'W1', variantId: 'wall' }, { type: 'build', spotId: 'W2', variantId: 'wall' }], goldAfterMorning: 8 },
  // Day 5: nothing. The windmill is knocked down: 3 + 0 + 2.
  { build: [], hits: [['M1', 9999]], goldAfterMorning: 13 },
  // Day 6: castle to level 2 as a court for 10 → 3. Morning: court 5 + 2, mill 2, granary 3.
  { build: [{ type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }], goldAfterMorning: 15 },
  // Day 7: gold mine 9 → 6. The mine falls and the castle is hurt: 7 + 2 + 3, mine pays nothing.
  { build: [{ type: 'build', spotId: 'R1', variantId: 'goldmine' }], hits: [['R1', 9999], [CASTLE_SPOT, 650]], goldAfterMorning: 18 },
  // Day 8: repair the mine 5, upgrade the windmill 7 → 6. Morning: 7 + 4 + 3 + 4.
  { build: [{ type: 'repair', spotId: 'R1' }, { type: 'upgrade', spotId: 'M1' }], goldAfterMorning: 24 },
  // Day 9: upgrade the granary 7, the tower 5, the bowmen 6 → 6. Morning: 7 + 4 + 4 + 4 (the granary moves on from its old cap of 3).
  { build: [{ type: 'upgrade', spotId: 'M2' }, { type: 'upgrade', spotId: 'T1' }, { type: 'upgrade', spotId: 'BA1' }], goldAfterMorning: 25 },
  // Day 10: wall 2 → 23. The last night; no morning follows.
  { build: [{ type: 'build', spotId: 'W3', variantId: 'wall' }], goldAfterMorning: 23 },
];

describe('a whole battle without combat', () => {
  it('follows the expected gold curve, survives a save and load every morning, and ends in victory', () => {
    let s = newGame();
    for (const [i, day] of DAYS.entries()) {
      expect(s.day).toBe(i + 1);
      for (const cmd of day.build) accept(s, cmd);
      accept(s, { type: 'startNight' });
      for (const [spotId, amount] of day.hits ?? []) damageBuilding(s, WORLD, spotId, amount, HIT);
      endNight(s, WORLD);
      expect(s.gold, `after night ${i + 1}`).toBe(day.goldAfterMorning);
      if (s.phase === 'day') {
        s = fromSave(JSON.parse(JSON.stringify(toSave(s, WORLD))), CONTENT)!;
        expect(s).not.toBeNull();
      }
    }
    expect(s.phase).toBe('won');
    // Eight untouched nights; one that cost the windmill (50); one with the level 2 castle at 650 of
    // 1300 that cost the mine as well (750 − 50).
    expect(s.nightScores).toEqual([1000, 1000, 1000, 1000, 950, 1000, 700, 1000, 1000, 1000]);
  });
});
