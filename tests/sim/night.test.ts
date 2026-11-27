import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, damageBuilding, drainEvents, endNight, nightSeed, startNight } from '../../src/sim';
import { HIT, WORLD, accept, newGame, quietNight } from '../helpers';

/** Gold received in the morning after a quiet night. */
function morningGold(state: ReturnType<typeof newGame>): number {
  const before = state.gold;
  quietNight(state);
  return state.gold - before;
}

describe('morning income', () => {
  it('pays the castle income alone when nothing is built', () => {
    const s = newGame();
    expect(morningGold(s)).toBe(3);
    expect(s).toMatchObject({ day: 2, phase: 'day' });
  });

  it('pays a windmill from the first morning', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(morningGold(s)).toBe(3 + 2);
  });

  it('pays a granary 0, 1, 2, 3, 3, 3: level with a windmill on the sixth morning', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
    const granary = Array.from({ length: 6 }, () => morningGold(s) - 3);
    expect(granary).toEqual([0, 1, 2, 3, 3, 3]);
    expect(granary.reduce((a, b) => a + b, 0)).toBe(6 * 2);
  });

  it('keeps the granary count on upgrade and raises only the cap', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
    for (let i = 0; i < 4; i += 1) quietNight(s);                 // paid 0, 1, 2, 3; the count is now 4
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    accept(s, { type: 'upgrade', spotId: 'M1' });
    expect(morningGold(s) - 5).toBe(4);
    expect(morningGold(s) - 5).toBe(5);
    expect(morningGold(s) - 5).toBe(5);
  });

  it('lets a raised granary climb as many steps a morning as it has levels', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
    quietNight(s);                                                // paid 0; the count is now 1
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    accept(s, { type: 'upgrade', spotId: 'M1' });
    // One step a morning would pay 1, 2, 3, 4: a second level bought late would never reach its cap.
    expect([morningGold(s) - 5, morningGold(s) - 5, morningGold(s) - 5, morningGold(s) - 5]).toEqual([1, 3, 5, 5]);
    expect(s.buildings.M1.growth).toBe(6);
  });

  it('does not let a granary save up while it sits at its cap', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
    for (let i = 0; i < 6; i += 1) quietNight(s);                 // paid 0, 1, 2, 3, 3, 3
    expect(s.buildings.M1.growth).toBe(4);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    accept(s, { type: 'upgrade', spotId: 'M1' });
    expect([morningGold(s) - 5, morningGold(s) - 5, morningGold(s) - 5]).toEqual([4, 5, 5]);
  });

  it('reports each payment as an event', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    drainEvents(s);
    quietNight(s);
    expect(drainEvents(s)).toEqual([
      { type: 'nightStarted', day: 1 },
      { type: 'nightEnded', day: 1, score: 1000, held: 1000, kingFalls: 0, fallPenalty: 0, buildingsLost: 0, buildingPenalty: 0 },
      { type: 'income', spotId: CASTLE_SPOT, amount: 3 },
      { type: 'income', spotId: 'M1', amount: 2 },
      { type: 'dayStarted', day: 2 },
    ]);
  });
});

describe('buildings knocked down at night', () => {
  it('rebuilds a mill for free but pays nothing for it that morning', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, 'M1', 9999, HIT);
    expect(s.buildings.M1).toMatchObject({ hp: 0, destroyedTonight: true });
    const before = s.gold;
    endNight(s, WORLD);
    expect(s.gold - before).toBe(3);
    expect(s.buildings.M1).toMatchObject({ hp: 150, destroyedTonight: false, ruined: false });
    expect(morningGold(s)).toBe(3 + 2);
  });

  it('heals a damaged building that survived, and pays for it', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, 'M1', 100, HIT);
    damageBuilding(s, WORLD, CASTLE_SPOT, 300, HIT);
    const before = s.gold;
    endNight(s, WORLD);
    expect(s.gold - before).toBe(3 + 2);
    expect(s.buildings.M1.hp).toBe(150);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(800);
  });

  it('restarts a destroyed granary: that morning counts as its first', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
    for (let i = 0; i < 3; i += 1) quietNight(s);                 // paid 0, 1, 2
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, 'M1', 9999, HIT);
    const before = s.gold;
    endNight(s, WORLD);
    expect(s.gold - before).toBe(3);
    expect(morningGold(s) - 3).toBe(1);
    expect(morningGold(s) - 3).toBe(2);
  });

  it('leaves a destroyed mine in ruins and without income until it is repaired', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, 'R1', 9999, HIT);
    endNight(s, WORLD);
    expect(s.buildings.R1).toMatchObject({ ruined: true, hp: 0, destroyedTonight: false });
    expect(morningGold(s)).toBe(3);
    accept(s, { type: 'repair', spotId: 'R1' });
    expect(morningGold(s)).toBe(3 + 4);
  });

  it('reports the destruction once and ignores further damage', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    accept(s, { type: 'startNight' });
    drainEvents(s);
    damageBuilding(s, WORLD, 'M1', 9999, HIT);
    damageBuilding(s, WORLD, 'M1', 10, HIT);
    damageBuilding(s, WORLD, 'nope', 10, HIT);
    damageBuilding(s, WORLD, 'constructor', 10, HIT);
    expect(drainEvents(s)).toEqual([{ type: 'buildingDestroyed', spotId: 'M1', source: HIT }]);
  });

  it('ignores damage that is zero, negative or not a number', () => {
    const s = newGame();
    accept(s, { type: 'startNight' });
    for (const amount of [0, -5, NaN]) damageBuilding(s, WORLD, CASTLE_SPOT, amount, HIT);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(800);
  });
});

describe('end of the battle', () => {
  it('is lost when the castle falls, with no score for that night and no morning', () => {
    const s = newGame();
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, CASTLE_SPOT, 9999, HIT);
    endNight(s, WORLD);
    expect(s).toMatchObject({ phase: 'lost', day: 1, gold: 12, nightScores: [] });
    expect(s.events.at(-1)).toEqual({ type: 'battleEnded', result: 'lost' });
    expect(s.events.some((e) => e.type === 'nightEnded')).toBe(false);
  });

  it('is won after the tenth night, with no morning after it', () => {
    const s = newGame();
    for (let night = 1; night <= 9; night += 1) quietNight(s);
    expect(s).toMatchObject({ day: 10, phase: 'day' });
    const gold = s.gold;
    quietNight(s);
    expect(s).toMatchObject({ phase: 'won', day: 10, gold });
    expect(s.nightScores).toHaveLength(10);
    expect(s.events.slice(-2)).toEqual([
      { type: 'nightEnded', day: 10, score: 1000, held: 1000, kingFalls: 0, fallPenalty: 0, buildingsLost: 0, buildingPenalty: 0 },
      { type: 'battleEnded', result: 'won' },
    ]);
  });

  it('scores 1000 for a night with an untouched castle and 750 with the castle at half health', () => {
    const s = newGame();
    quietNight(s);
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, CASTLE_SPOT, 400, HIT);
    endNight(s, WORLD);
    expect(s.nightScores).toEqual([1000, 750]);
  });

  it('takes 100 off a night for each fall of the king and 50 for each building lost, walls apart, and says so', () => {
    const s = newGame();
    s.gold = 999;
    for (const [spotId, variantId] of [['M1', 'windmill'], ['T1', 'arrowtower'], ['W1', 'wall']]) accept(s, { type: 'build', spotId, variantId });
    accept(s, { type: 'startNight' });
    s.king.fallsTonight = 2;
    for (const spotId of ['M1', 'T1', 'W1']) damageBuilding(s, WORLD, spotId, 9999, HIT);
    damageBuilding(s, WORLD, CASTLE_SPOT, 400, HIT);
    drainEvents(s);
    endNight(s, WORLD);
    expect(s.nightScores).toEqual([750 - 200 - 100]);
    expect(drainEvents(s)[0]).toEqual({ type: 'nightEnded', day: 1, score: 450, held: 750, kingFalls: 2, fallPenalty: 200, buildingsLost: 2, buildingPenalty: 100 });
  });

  it('never scores a night below zero', () => {
    const s = newGame();
    accept(s, { type: 'startNight' });
    s.king.fallsTonight = 30;
    endNight(s, WORLD);
    expect(s.nightScores).toEqual([0]);
  });

  it('gives every morning the generator state of its day, whatever the night used up', () => {
    const s = newGame();
    accept(s, { type: 'startNight' });
    s.rng = 12345;
    endNight(s, WORLD);
    expect(s.rng).toBe(nightSeed(42, 2));
  });

  it('refuses to end a night that has not started', () => {
    expect(() => endNight(newGame(), WORLD)).toThrow(/endNight/);
    const s = newGame();
    startNight(s, WORLD);
    expect(() => startNight(s, WORLD)).toThrow(/startNight/);
  });
});
