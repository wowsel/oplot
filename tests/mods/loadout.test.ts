import { describe, expect, it } from 'vitest';
import { createGame, fromSave, toSave } from '../../src/sim';
import { TEST_CONTENT, game, world } from './fixtures';

describe('a loadout', () => {
  it('is refused when it names an unknown modifier, a built-in property or the same one twice', () => {
    expect(() => game(['nope'])).toThrow(/unknown modifier: nope/);
    expect(() => game(['constructor'])).toThrow(/unknown modifier: constructor/);
    expect(() => game(['masons'], ['masons'])).toThrow(/listed twice/);
  });

  it('is copied, so that later changes to the caller\'s arrays do not reach the battle', () => {
    const perks = ['masons'];
    const s = createGame(world, { seed: 1, loadout: { perks, mutations: [] } });
    perks.push('treasury');
    expect(s.loadout.perks).toEqual(['masons']);
  });

  it('is put in the order of the game data, so that the slots chosen do not change the battle', () => {
    expect(game(['treasury', 'masons'], ['horde', 'poverty']).loadout).toEqual({ perks: ['masons', 'treasury'], mutations: ['poverty', 'horde'] });
  });

  it('gives a cell of state to the modifiers that ask for one, and to no others', () => {
    expect(game(['masons', 'lastStand', 'horde']).modState).toEqual({ lastStand: { used: false } });
    expect(game().modState).toEqual({});
  });
});

describe('fromSave checks the loadout and its state', () => {
  const good = () => JSON.parse(JSON.stringify(toSave(game(['masons', 'lastStand'], ['horde']), world))) as Record<string, any>;
  const broken: [string, (s: Record<string, any>) => unknown][] = [
    ['an unknown perk', (s) => ({ ...s, loadout: { ...s.loadout, perks: ['nope'] }, modState: {} })],
    ['a modifier listed twice', (s) => ({ ...s, loadout: { perks: ['masons'], mutations: ['masons'] }, modState: {} })],
    ['a loadout out of order', (s) => ({ ...s, loadout: { ...s.loadout, perks: ['lastStand', 'masons'] } })],
    ['a missing cell', (s) => ({ ...s, modState: {} })],
    ['a cell nobody owns', (s) => ({ ...s, modState: { ...s.modState, masons: 1 } })],
    ['a cell of the wrong shape', (s) => ({ ...s, modState: { lastStand: { used: 'yes' } } })],
  ];

  it.each(broken)('%s', (_name, mutate) => {
    expect(fromSave(mutate(good()), TEST_CONTENT)).toBeNull();
  });

  it('accepts the untouched save and restores the loadout and its state', () => {
    const loaded = fromSave(good(), TEST_CONTENT)!;
    expect(loaded.loadout).toEqual({ perks: ['masons', 'lastStand'], mutations: ['horde'] });
    expect(loaded.modState).toEqual({ lastStand: { used: false } });
  });
});
