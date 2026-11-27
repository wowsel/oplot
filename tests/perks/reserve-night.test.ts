/**
 * A night that never ended (found by plan 14's measuring): «Каменный перевал», the careless player,
 * seed 164, night 4, with «Резерв». Soldiers brought back by the perk walked out to their far post
 * through their own gateway, where the raiders they taunted stood and struck them; being far from
 * their post they took on nobody, fell, came back, and so for ever.
 */
import { describe, expect, it } from 'vitest';
import { LIMITS, RECKLESS, playGame } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { createWorld } from '../../src/sim';

describe('the night with «Резерв» that hung', () => {
  it('ends', () => {
    const world = createWorld(CONTENT, 'stonepass');
    const game = playGame(world, RECKLESS, 164, { ...LIMITS, nights: 4, loadout: { perks: ['reserve'], mutations: [] } });
    expect(game.refused).toEqual([]);
    expect(game.nights.map((n) => n.result)).not.toContain('hung');
    expect(game.nights).toHaveLength(4);
  }, 120_000);
});
