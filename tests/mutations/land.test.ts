/** Plan 26: a land of the march offers no mutation that would raise the score there for nothing. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { createGame, createWorld, fromSave, loadoutProblem, offeredMutations, toSave, type Content } from '../../src/sim';

/** The game with one more land: the first one, as a land of the march. */
const WITH_MARCH: Content = { ...CONTENT, lands: { ...CONTENT.lands, trail: { ...CONTENT.lands.greenford, id: 'trail', march: true } } };
const ALL = ['horde', 'hardened', 'swift', 'poverty', 'fragileKing', 'costOfError'];

describe('the mutations a land offers', () => {
  it('are all of them on a land where the king falls and buildings stand, in the order of the data', () => {
    for (const landId of Object.keys(CONTENT.lands).filter((id) => !CONTENT.lands[id].march)) expect(offeredMutations(CONTENT, landId), landId).toEqual(ALL);
    // The game's own land of the march (plan 25) offers the four that mean something there.
    expect(offeredMutations(CONTENT, 'serpentine')).toEqual(['horde', 'hardened', 'swift', 'poverty']);
    expect(offeredMutations(WITH_MARCH, 'greenford')).toEqual(ALL);
  });

  it('are not «Хрупкий король» and «Цена ошибки» on a land of the march', () => {
    expect(offeredMutations(WITH_MARCH, 'trail')).toEqual(['horde', 'hardened', 'swift', 'poverty']);
  });

  it('are never perks', () => {
    for (const id of offeredMutations(CONTENT, 'greenford')) expect(CONTENT.mods[id].kind).toBe('mutation');
  });
});

describe('a loadout on a land', () => {
  const loadout = { perks: ['loan'], mutations: ['horde', 'fragileKing'] };

  it('is judged without the land when none is named', () => {
    expect(loadoutProblem(WITH_MARCH, loadout)).toBeNull();
    expect(loadoutProblem(WITH_MARCH, loadout, 'greenford')).toBeNull();
  });

  it('is refused on a land of the march for a mutation that is not for it', () => {
    expect(loadoutProblem(WITH_MARCH, loadout, 'trail')).toBe('fragileKing is not for the land trail');
    expect(loadoutProblem(WITH_MARCH, { perks: [], mutations: ['costOfError'] }, 'trail')).toBe('costOfError is not for the land trail');
    expect(loadoutProblem(WITH_MARCH, { perks: ['loan'], mutations: ['horde', 'poverty'] }, 'trail')).toBeNull();
  });

  it('is refused by a new battle there, and by a save that carries it', () => {
    const trail = createWorld(WITH_MARCH, 'trail');
    expect(() => createGame(trail, { seed: 1, loadout })).toThrow('fragileKing is not for the land trail');
    expect(createGame(trail, { seed: 1, loadout: { perks: [], mutations: ['horde'] } }).loadout.mutations).toEqual(['horde']);
    const ford = createWorld(WITH_MARCH, 'greenford');
    const save = JSON.parse(JSON.stringify(toSave(createGame(ford, { seed: 1, loadout }), ford)));
    expect(fromSave(save, WITH_MARCH)).not.toBeNull();
    expect(fromSave({ ...save, landId: 'trail' }, WITH_MARCH)).toBeNull();
  });
});
