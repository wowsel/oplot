/** Plan 14, part Г: the bots take a loadout. */
import { describe, expect, it } from 'vitest';
import { LIMITS, RECKLESS, SENSIBLE, playGame } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { createWorld, fromSave, toSave, type GameState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const with_ = (...perks: string[]) => ({ ...LIMITS, loadout: { perks, mutations: [] } });

describe('a battle played by a bot with a loadout', () => {
  it('without one, and with the empty one, is the battle it was', () => {
    const plain = playGame(WORLD, SENSIBLE, 2, { ...LIMITS, nights: 4 });
    expect(playGame(WORLD, SENSIBLE, 2, { ...LIMITS, nights: 4, loadout: { perks: [], mutations: [] } })).toEqual(plain);
    expect(playGame(WORLD, SENSIBLE, 2, { ...LIMITS, nights: 4, loadout: undefined })).toEqual(plain);
  }, 60_000);

  // Reserve and the last stand are of one group since design 11.4: the loadout of three became one of two.
  it('is played to its end with each perk, and with two of different groups, without a refused command or a hung night', () => {
    for (const perks of [['reserve'], ['lastStand'], ['royalBow'], ['royalBow', 'reserve']]) {
      for (const strategy of [SENSIBLE, RECKLESS]) {
        const game = playGame(WORLD, strategy, 3, with_(...perks));
        expect([perks.join('+'), strategy.id, game.refused]).toEqual([perks.join('+'), strategy.id, []]);
        expect(game.nights.filter((n) => n.result === 'hung')).toEqual([]);
        expect(game.nights.length).toBeGreaterThan(0);
      }
    }
  }, 120_000);

  it('is another battle with a perk than without: the king with the bow has three quarters of his health', () => {
    let hp = 0;
    playGame(WORLD, RECKLESS, 1, { ...with_('royalBow'), nights: 1, watch: (s) => { hp = Math.max(hp, s.units.find((u) => u.kind === 'king')?.maxHp ?? 0); } });
    expect(hp).toBe(CONTENT.units.king.hp * 0.75);
  }, 60_000);

  it('refuses a loadout the game refuses', () => {
    expect(() => playGame(WORLD, SENSIBLE, 1, with_('nothing-of-the-kind'))).toThrow(/unknown modifier/);
  });

  // The night task of version 2: a save is not only loaded, the battle goes on from it.
  it('goes on from a loaded save with the save\'s own loadout, the same way each time', () => {
    let save: unknown = null;
    playGame(WORLD, SENSIBLE, 4, { ...with_('reserve', 'loan'), nights: 3, watch: (s, w) => { if (save === null && s.phase === 'day' && s.day === 3) save = JSON.parse(JSON.stringify(toSave(s, w))); } });
    expect(save).not.toBeNull();
    const go = (): { state: GameState; nights: number[]; refused: string[] } => {
      const state = fromSave(JSON.parse(JSON.stringify(save)), CONTENT)!;
      const game = playGame(WORLD, SENSIBLE, 4, { ...LIMITS, nights: 2, from: state });
      return { state, nights: game.nights.map((n) => n.night), refused: game.refused };
    };
    const one = go();
    expect(one.nights).toEqual([3, 4]);
    expect(one.refused).toEqual([]);
    expect([...one.state.loadout.perks].sort()).toEqual(['loan', 'reserve']);
    expect(go().state).toEqual(one.state);
  }, 120_000);
});
