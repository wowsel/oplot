/**
 * The hand and a wall between the king and his enemy. A blade does not reach through a wall
 * (`soldiers.ts`, `king.ts`), and a hand that took "within the blade's length" for "within reach"
 * left the king standing by his own wall while the last marauder of the night took the wall down
 * from outside: the night ran to its limit (Stonepass, hard level, the greedy row, seed 35, night 5 —
 * the one hung night of the report of 2026-10-08). The levels are gone (plan 34): the battle is played
 * on the pass as it is, and on the pass made heavy as that level was — enemies tougher by two fifths,
 * a castle a fifth weaker — by a tune of this test's own. Neither is, step for step, the battle that
 * hung; what is asked is what was asked: the greedy row's nights are fought out, none runs to its limit.
 */
import { describe, expect, it } from 'vitest';
import { GREEDY, playGame } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { createWorld, type Content, type PerLevel } from '../../src/sim';

describe('the hand at a wall', () => {
  it('goes round to an enemy that strikes his wall from outside: the night that hung is held', () => {
    const pass = CONTENT.lands.stonepass;
    const heavy: Content = {
      ...CONTENT,
      lands: {
        ...CONTENT.lands,
        stonepass: {
          ...pass,
          enemyHp: Object.fromEntries(Object.values(CONTENT.units).filter((u) => u.side === 'enemy' && u.id !== 'chief' && u.id !== 'brute').map((u) => [u.id, 1.4])),
          tune: { buildings: { castle: { hp: CONTENT.buildings.castle.hp.map((hp) => Math.round(hp * 0.8)) as unknown as PerLevel } } },
        },
      },
    };
    for (const content of [CONTENT, heavy]) {
      const g = playGame(createWorld(content, 'stonepass'), GREEDY, 35);
      expect(g.refused).toEqual([]);
      expect(g.nights.map((n) => n.result)).not.toContain('hung');
      // The fifth night was the one: 300 seconds, the limit.
      if (g.nights[4]) expect(g.nights[4].seconds).toBeLessThan(200);
    }
  }, 120_000);
});
