/** Plan 15: the collector looks at a battle and changes nothing in it. */
import { describe, expect, it } from 'vitest';
import { LIMITS, RECKLESS, collector, meanBehaviour, playGame } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { createWorld } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');

describe('the collector', () => {
  it('leaves the record of the battle as it is without it', () => {
    const plain = playGame(WORLD, RECKLESS, 2, { ...LIMITS, nights: 3 });
    const c = collector(2);
    expect(playGame(WORLD, RECKLESS, 2, { ...LIMITS, nights: 3, watch: c.watch })).toEqual(plain);
    const b = c.behaviour;
    // The king of this row goes out and kills; the castle is among what was built by the second night.
    expect(b.kingBlows + b.kingAbility).toBeGreaterThan(0);
    expect(b.kingSteps).toBeGreaterThan(0);
    expect(b.kingSteps).toBeLessThanOrEqual(b.steps);
    expect(b.built.citadel ?? b.built.castle).toBeGreaterThanOrEqual(1);
    expect(b.goldByMod).toEqual({});
  }, 60_000);

  it('counts what a perk gave and took', () => {
    const c = collector();
    playGame(WORLD, RECKLESS, 2, { ...LIMITS, nights: 3, watch: c.watch, loadout: { perks: ['loan'], mutations: [] } });
    // Two nights lived through at the least are two mornings of the loan.
    expect(c.behaviour.goldByMod.loan).toBeLessThanOrEqual(-2);
    expect(c.behaviour.goldByMod.loan! % 2).toBe(-0);
  }, 60_000);

  it('averages battles number by number and key by key', () => {
    const a = collector().behaviour, b = collector().behaviour;
    a.kingBlows = 4; b.kingBlows = 2; a.built = { mill: 2 }; b.built = { mill: 1, wall: 2 };
    const m = meanBehaviour([a, b]);
    expect(m.kingBlows).toBe(3);
    expect(m.built).toEqual({ mill: 1.5, wall: 1 });
  });
});
