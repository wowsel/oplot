/** Plan 15: «Ссуда» — gold now, less from the castle for five mornings. */
import { describe, expect, it } from 'vitest';
import { CONTENT as GAME, STR } from '../../src/content';
import { LOAN } from '../../src/content/perks/loan';
import { CASTLE_SPOT, createGame, createWorld, drainEvents, endNight, fromSave, incomeOf, toSave, type GameState } from '../../src/sim';
import { PERK_CONTENT, WORLD, quiet } from './fixtures';

const game = (perks: string[]): GameState => createGame(WORLD, { seed: 5, loadout: { perks, mutations: [] } });
/** The night nobody comes to, and the morning after it; what the morning told. */
const morning = (s: GameState) => {
  quiet(s);
  drainEvents(s);
  endNight(s, WORLD);
  return drainEvents(s).filter((e) => e.type === 'income');
};

describe('«Ссуда»', () => {
  const start = PERK_CONTENT.economy.startGold, castle = PERK_CONTENT.economy.castleIncome[0];

  it('gives ten gold more to begin with', () => {
    expect(game([]).gold).toBe(start);
    expect(game(['loan']).gold).toBe(start + 10);
    expect(createGame(createWorld(GAME, 'greenford'), { seed: 1, loadout: { perks: ['loan'], mutations: [] } }).gold).toBe(GAME.economy.startGold + LOAN.startGold);
  });

  it('takes two gold on each of the first five mornings, and names itself', () => {
    const s = game(['loan']);
    for (let day = 1; day <= 5; day += 1) {
      const before = s.gold;
      expect(morning(s)).toEqual([
        { type: 'income', spotId: CASTLE_SPOT, amount: castle },
        { type: 'income', spotId: CASTLE_SPOT, amount: -2, modId: 'loan' },
      ]);
      expect(s.gold).toBe(before + castle - 2);
    }
  });

  it('takes nothing from the sixth morning on', () => {
    const s = game(['loan']);
    for (let day = 1; day <= 5; day += 1) morning(s);
    const before = s.gold;
    expect(morning(s)).toEqual([{ type: 'income', spotId: CASTLE_SPOT, amount: castle }]);
    expect(s.gold).toBe(before + castle);
  });

  it('pays itself back and costs nothing more: ten given, ten taken', () => {
    const plain = game([]), s = game(['loan']);
    for (let day = 1; day <= 7; day += 1) { morning(plain); morning(s); }
    expect(s.gold).toBe(plain.gold);
    expect(LOAN.mornings * LOAN.less).toBe(LOAN.startGold);
  });

  it('never takes more than there is', () => {
    const s = game(['loan']);
    quiet(s);
    s.gold = 0;
    // The castle of the fixture pays three: after the two are taken one is left; with no income nothing would be taken below zero.
    s.buildings[CASTLE_SPOT].level = 1;
    endNight(s, WORLD);
    expect(s.gold).toBe(castle - 2);
    expect(s.gold).toBeGreaterThanOrEqual(0);
  });

  it('leaves what the castle is said to pay as it was', () => {
    const s = game(['loan']);
    expect(incomeOf(s, WORLD, s.buildings[CASTLE_SPOT])).toBe(castle);
  });

  it('keeps counting the mornings after a save and a load: it counts by the day', () => {
    const s = game(['loan']);
    for (let day = 1; day <= 4; day += 1) morning(s);
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, WORLD))), PERK_CONTENT)!;
    expect(morning(loaded).map((e) => (e.type === 'income' ? e.amount : 0))).toEqual([castle, -2]);
    expect(morning(loaded).map((e) => (e.type === 'income' ? e.amount : 0))).toEqual([castle]);
  });

  it('says its numbers to the player', () => {
    expect(STR['perk.loan.desc']).toContain(`+${LOAN.startGold} золота`);
    expect(STR['perk.loan.desc']).toContain(`первые ${LOAN.mornings} утр`);
    expect(STR['perk.loan.desc']).toContain(`на ${LOAN.less} золота меньше`);
  });
});
