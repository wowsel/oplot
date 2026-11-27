/** Plan 26: the mutations make every night's score larger; with none of them it is what it was. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { CASTLE_SPOT, applyCommand, createGame, createWorld, drainEvents, endNight, maxHp, scoreBonusPct, type Content, type GameState } from '../../src/sim';

/** The game with mutations of the scores the cases need: the numbers of the game's own are tuned by the bots' rows. */
const SCORED: Content = {
  ...CONTENT,
  mods: {
    ...CONTENT.mods,
    plus30: { id: 'plus30', kind: 'mutation', scorePct: 30 },
    plus20: { id: 'plus20', kind: 'mutation', scorePct: 20 },
    plus40: { id: 'plus40', kind: 'mutation', scorePct: 40 },
    plain: { id: 'plain', kind: 'mutation' },
  },
};
const WORLD = createWorld(SCORED, 'greenford');

/** One night closed with the castle at this share of its health and so many falls of the king. */
function night(mutations: string[], castleShare: number, kingFalls: number): { state: GameState; ended: Record<string, unknown> } {
  const state = createGame(WORLD, { seed: 3, loadout: { perks: [], mutations } });
  expect(applyCommand(state, WORLD, { type: 'startNight' })).toEqual({ ok: true });
  state.spawns = [];
  const castle = state.buildings[CASTLE_SPOT];
  castle.hp = maxHp(state, WORLD, castle) * castleShare;
  state.king.fallsTonight = kingFalls;
  drainEvents(state);
  endNight(state, WORLD);
  return { state, ended: drainEvents(state).find((e) => e.type === 'nightEnded') as unknown as Record<string, unknown> };
}

describe('the score under mutations', () => {
  it('adds up the percents of the loadout\'s mutations; a perk and a mutation without a score add nothing', () => {
    expect(scoreBonusPct(SCORED, { mutations: [] })).toBe(0);
    expect(scoreBonusPct(SCORED, { mutations: ['plus30'] })).toBe(30);
    expect(scoreBonusPct(SCORED, { mutations: ['plus30', 'plus20', 'plain'] })).toBe(50);
    expect(scoreBonusPct(SCORED, { mutations: ['no-such'] })).toBe(0);
    expect(scoreBonusPct(CONTENT, CONTENT.economy.defaultLoadout!)).toBe(0);
  });

  it('1000 − 100 at ×1.3 is 1170', () => {
    const { state, ended } = night(['plus30'], 1, 1);
    expect(ended).toEqual({ type: 'nightEnded', day: 1, score: 1170, held: 1000, kingFalls: 1, fallPenalty: 100, buildingsLost: 0, buildingPenalty: 0 });
    expect(state.nightScores).toEqual([1170]);
  });

  it('600 − 300 at ×1.6 is 480', () => {
    const { state, ended } = night(['plus20', 'plus40'], 0.2, 3);
    expect(ended).toMatchObject({ score: 480, held: 600, fallPenalty: 300 });
    expect(state.nightScores).toEqual([480]);
  });

  it('is a whole number, and never below zero', () => {
    expect(night(['plus30'], 0.333, 0).ended.score).toBe(Math.round(Math.round(500 + 500 * 0.333) * 1.3));
    expect(night(['plus30'], 0.1, 30).ended.score).toBe(0);
  });

  it('is what it always was with no mutation, and the event says the same things', () => {
    const { ended } = night([], 0.5, 2);
    expect(ended).toEqual({ type: 'nightEnded', day: 1, score: 550, held: 750, kingFalls: 2, fallPenalty: 200, buildingsLost: 0, buildingPenalty: 0 });
    expect(Object.keys(night(['plus30'], 0.5, 2).ended)).toEqual(Object.keys(ended));
  });
});
