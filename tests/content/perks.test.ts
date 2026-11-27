/** Plan 14: the game's own modifiers and the rules of its loadout, as data. */
import { describe, expect, it } from 'vitest';
import { CONTENT, STR } from '../../src/content';
import { PERKS } from '../../src/content/perks';
import { inContentOrder, loadoutProblem } from '../../src/sim';

describe('the modifiers of the game', () => {
  it('are the perks and, after them, the mutations, each under its own id and each saying its kind', () => {
    const perks = Object.entries(CONTENT.mods).filter(([, mod]) => mod.kind === 'perk');
    expect(Object.fromEntries(perks)).toEqual(PERKS);
    // The perks first: whoever takes the first modifier takes a perk.
    expect(Object.keys(CONTENT.mods).slice(0, perks.length)).toEqual(Object.keys(PERKS));
    for (const [id, mod] of Object.entries(CONTENT.mods)) {
      expect(mod.id, id).toBe(id);
      expect(mod.kind, id).toMatch(/^(perk|mutation)$/);
    }
    for (const mod of Object.values(PERKS)) expect(mod.kind, mod.id).toBe('perk');
  });

  it('have a name and a description for the player', () => {
    for (const [id, mod] of Object.entries(CONTENT.mods)) {
      expect(STR[`${mod.kind}.${id}.name`], id).toMatch(/\S/);
      expect(STR[`${mod.kind}.${id}.desc`], id).toMatch(/\S/);
    }
  });

  it('are not what the variants of buildings carry: those say no kind and answer no timer', () => {
    for (const def of Object.values(CONTENT.buildings)) {
      for (const v of def.variants) {
        if (!v.mod) continue;
        expect(v.mod.kind, v.id).toBeUndefined();
        expect(v.mod.onTimer, v.id).toBeUndefined();
        expect(Object.hasOwn(CONTENT.mods, v.mod.id), v.id).toBe(false);
      }
    }
  });
});

describe('the loadout of the game', () => {
  const { loadoutLimits, defaultLoadout } = CONTENT.economy;

  // Design 11.4, the owner's decision: the count of five perks gave way to one perk of a group.
  it('holds three mutations at most and counts no perks: those are held by their groups', () => {
    expect(loadoutLimits).toEqual({ mutations: 3 });
  });

  it('gives every perk one of the four groups', () => {
    for (const [id, mod] of Object.entries(CONTENT.mods)) {
      if (mod.kind === 'perk') expect(mod.group, id).toMatch(/^(economy|king|army|fort)$/);
    }
  });

  it('takes one perk of a group and refuses two, by name', () => {
    expect(loadoutProblem(CONTENT, { perks: ['royalBow', 'reserve'], mutations: [] })).toBeNull();
    expect(loadoutProblem(CONTENT, { perks: ['reserve', 'lastStand'], mutations: [] })).toBe('two perks of one group (army): reserve and lastStand');
  });

  it('has a default that the rules accept and that stands in the order of the data', () => {
    expect(defaultLoadout).toBeDefined();
    const loadout = { perks: [...defaultLoadout!.perks], mutations: [...defaultLoadout!.mutations] };
    expect(loadoutProblem(CONTENT, loadout)).toBeNull();
    expect(inContentOrder(CONTENT, loadout)).toEqual(loadout);
  });

  it('has a default that opens nothing that is not there: every flag of its perks names a variant of the game', () => {
    const variants = new Set(Object.values(CONTENT.buildings).flatMap((def) => def.variants.map((v) => v.id)));
    for (const id of defaultLoadout!.perks) {
      for (const flag of CONTENT.mods[id].flags ?? []) {
        if (flag.startsWith('unlock.')) expect(variants.has(flag.slice('unlock.'.length)), `${id}: ${flag}`).toBe(true);
      }
    }
  });
});
