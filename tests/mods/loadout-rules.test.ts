/** Plan 14, part B: a loadout has two halves, each with its own kind of modifier and its own limit. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { createGame, createWorld, fromSave, loadoutProblem, toSave, type Content, type ModDef } from '../../src/sim';

const perk = (id: string): ModDef => ({ id, kind: 'perk' });
const mutation = (id: string): ModDef => ({ id, kind: 'mutation' });
const PERKS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'], MUTATIONS = ['m1', 'm2', 'm3', 'm4'];
const RULED: Content = {
  ...CONTENT,
  economy: { ...CONTENT.economy, loadoutLimits: { perks: 5, mutations: 3 }, defaultLoadout: { perks: [], mutations: [] } },
  mods: Object.fromEntries([...PERKS.map(perk), ...MUTATIONS.map(mutation), { id: 'plain' }].map((m) => [m.id, m])),
};
const WORLD = createWorld(RULED, 'greenford');
const problem = (perks: string[], mutations: string[] = []): string | null => loadoutProblem(RULED, { perks, mutations });

describe('the rules of a loadout', () => {
  it('refuse a mutation among the perks and a perk among the mutations, by name', () => {
    expect(problem(['m1'])).toBe('m1 is not a perk');
    expect(problem([], ['p1'])).toBe('p1 is not a mutation');
    expect(() => createGame(WORLD, { seed: 1, loadout: { perks: ['p1', 'm2'], mutations: [] } })).toThrow(/m2 is not a perk/);
  });

  it('take a modifier that declares no kind in either half', () => {
    expect(problem(['plain'])).toBeNull();
    expect(problem([], ['plain'])).toBeNull();
  });

  it('take five perks and refuse six; take three mutations and refuse four', () => {
    expect(problem(PERKS.slice(0, 5), MUTATIONS.slice(0, 3))).toBeNull();
    expect(problem(PERKS)).toBe('too many perks: 6, at most 5');
    expect(problem([], MUTATIONS)).toBe('too many mutations: 4, at most 3');
    expect(createGame(WORLD, { seed: 1, loadout: { perks: PERKS.slice(0, 5), mutations: MUTATIONS.slice(0, 3) } }).loadout.perks).toHaveLength(5);
  });

  it('set no limit where the content gives none', () => {
    expect(loadoutProblem({ ...RULED, economy: CONTENT.economy }, { perks: PERKS, mutations: MUTATIONS })).toBeNull();
  });

  it('name the first problem: an unknown id before a repeat, a repeat before the kind, the kind before the limit', () => {
    expect(problem(['p1', 'p1', 'nope'])).toBe('unknown modifier: nope');
    expect(problem(['m1', 'p1', 'p1'])).toBe('a modifier is listed twice');
    expect(problem([...PERKS.slice(0, 5), 'm1'])).toBe('m1 is not a perk');
    expect(problem(PERKS, ['p1'])).toBe('a modifier is listed twice');
    expect(problem(PERKS, MUTATIONS)).toBe('too many perks: 6, at most 5');
  });
});

describe('a save and the rules of its loadout', () => {
  const saved = (perks: string[], mutations: string[] = []): Record<string, any> => {
    const state = createGame(WORLD, { seed: 1 });
    return JSON.parse(JSON.stringify({ ...toSave(state, WORLD), loadout: { perks, mutations } })) as Record<string, any>;
  };

  it('is refused with six perks, and with a declared perk among the mutations', () => {
    expect(fromSave(saved(PERKS), RULED)).toBeNull();
    expect(fromSave(saved([], ['p1']), RULED)).toBeNull();
    expect(fromSave(saved(PERKS.slice(0, 5), ['m1']), RULED)?.loadout).toEqual({ perks: PERKS.slice(0, 5), mutations: ['m1'] });
  });

  it('is read as before with the empty loadout, and its version is still 2', () => {
    const state = createGame(WORLD, { seed: 7 });
    const save = toSave(state, WORLD);
    expect(save.version).toBe(2);
    expect(fromSave(JSON.parse(JSON.stringify(save)), RULED)).toEqual(state);
  });
});
