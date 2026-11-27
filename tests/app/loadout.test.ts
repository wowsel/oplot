import { describe, expect, it } from 'vitest';
import {
  EMPTY_LOADOUT, HIDDEN_MUTATIONS, HIDDEN_PERKS, defaultLoadout, isEmpty, limitsOf, loadoutFromUrl, newBattleLoadout, offered, onAgain,
  onNewBattle, playerCould, recordable, storedOrDefault,
} from '../../src/app/loadout';
import { CONTENT } from '../../src/content';
import { loadoutProblem, type Content, type ModDef } from '../../src/sim';

/** The game's data with more perks and some mutations than it has today: the rules must hold for whatever the data brings. */
function wider(limits = { perks: 3, mutations: 3 }, def = { perks: ['p2', 'p4'], mutations: [] as string[] }): Content {
  const mods: Record<string, ModDef> = {};
  // p1 and p2 are of one group; the rest of groups of their own.
  const groups: Record<string, string> = { p1: 'king', p2: 'king', p3: 'army', p4: 'fort', p5: 'economy', army: 'army' };
  for (const id of ['p1', 'p2', 'p3', 'p4', 'p5', 'army']) mods[id] = { id, kind: 'perk', group: groups[id] } as ModDef;
  for (const id of ['m1', 'hourglass', 'm2']) mods[id] = { id, kind: 'mutation' };
  return { ...CONTENT, mods, economy: { ...CONTENT.economy, loadoutLimits: limits, defaultLoadout: def } };
}

describe('what a player is offered', () => {
  it('is every perk of the game data, in its order — today all the perks the core has', () => {
    const all = offered(CONTENT);
    expect(all.perks).toEqual(Object.keys(CONTENT.mods).filter((id) => CONTENT.mods[id].kind === 'perk' && !HIDDEN_PERKS.includes(id)));
    expect(all.perks.length).toBeGreaterThan(0);
    for (const id of all.mutations) expect(HIDDEN_MUTATIONS).not.toContain(id);
  });

  it('is every perk of the data, and leaves out the mutations the game cannot show', () => {
    expect(HIDDEN_PERKS).toEqual([]);
    expect(offered(wider())).toEqual({ perks: ['p1', 'p2', 'p3', 'p4', 'p5', 'army'], mutations: ['m1', 'm2'] });
  });

  it('has the limits of the data, and none where the data gives none', () => {
    expect(limitsOf(wider({ perks: 3, mutations: 1 }))).toEqual({ perks: 3, mutations: 1 });
    const { loadoutLimits: _dropped, ...economy } = CONTENT.economy;
    expect(limitsOf({ ...CONTENT, economy }).perks).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('the default loadout', () => {
  it('is the one of the data, without what is not offered and within the limits', () => {
    expect(defaultLoadout(wider())).toEqual({ perks: ['p2', 'p4'], mutations: [] });
    expect(defaultLoadout(wider({ perks: 2, mutations: 0 }, { perks: ['p5', 'army', 'p2', 'p1', 'p3'], mutations: ['m1'] }))).toEqual({ perks: ['p1', 'p3'], mutations: [] });
    expect(loadoutProblem(CONTENT, defaultLoadout(CONTENT))).toBeNull();
  });
});

describe('a stored choice', () => {
  const c = wider();
  it('is the default loadout when nothing was stored', () => {
    expect(storedOrDefault(c, null)).toEqual(defaultLoadout(c));
  });
  it('loses what the game does not know or offer, what is of the wrong kind and what is said twice', () => {
    const stored = { perks: ['p3', 'nope', 'm1', 'p1', 'p3', 'army'], mutations: ['hourglass', 'p1', 'm2'] };
    const before = structuredClone(stored);
    const out = storedOrDefault(c, stored);
    expect(out).toEqual({ perks: ['p1', 'p3'], mutations: ['m2'] });
    // Two of one group: the first by the order of the data stays.
    expect(storedOrDefault(c, { perks: ['p2', 'p1', 'p4'], mutations: [] }).perks).toEqual(['p1', 'p4']);
    expect(loadoutProblem(c, out)).toBeNull();
    expect(stored).toEqual(before);
  });
  it('is cut to the limit, the first by the order of the data', () => {
    expect(storedOrDefault(c, { perks: ['p5', 'p4', 'p3', 'p2', 'p1'], mutations: [] }).perks).toEqual(['p1', 'p3', 'p4']);
  });
  it('is the default loadout when nothing of it is left, and stays empty when it was empty', () => {
    expect(storedOrDefault(c, { perks: ['gone'], mutations: [] })).toEqual(defaultLoadout(c));
    expect(storedOrDefault(c, { perks: [], mutations: [] })).toEqual(EMPTY_LOADOUT);
  });
});

describe('what a player could have chosen, and what sets a record', () => {
  const c = wider();
  it('is anything offered within the limits', () => {
    expect(playerCould(c, { perks: ['p1', 'p3'], mutations: ['m1'] })).toBe(true);
    expect(playerCould(c, { perks: ['p1', 'p2'], mutations: [] })).toBe(false);
    expect(playerCould(c, { perks: ['p1'], mutations: ['hourglass'] })).toBe(false);
    expect(playerCould(c, { perks: ['army'], mutations: [] })).toBe(true);
    expect(playerCould(c, { perks: ['p1', 'p3', 'p4', 'p5'], mutations: [] })).toBe(false);
  });
  it('the empty loadout sets a record everywhere; any other only where the loadouts are open', () => {
    expect(recordable(c, EMPTY_LOADOUT, false)).toBe(true);
    expect(recordable(c, EMPTY_LOADOUT, true)).toBe(true);
    expect(recordable(c, { perks: ['p1'], mutations: [] }, false)).toBe(false);
    expect(recordable(c, { perks: ['p1'], mutations: [] }, true)).toBe(true);
    expect(recordable(c, { perks: [], mutations: ['m1'] }, false)).toBe(false);
    expect(recordable(c, { perks: [], mutations: ['m1'] }, true)).toBe(true);
    expect(recordable(c, { perks: [], mutations: ['hourglass'] }, true)).toBe(false);
    expect(recordable(c, { perks: [], mutations: ['hourglass'] }, false)).toBe(false);
  });
});

describe('the loadout of a new battle nobody chose', () => {
  const c = wider();
  const fromUrl = { perks: ['p5'], mutations: [] };
  const stored = { perks: ['p1'], mutations: [] };
  it('is the one of the address before anything else', () => {
    expect(newBattleLoadout({ content: c, open: true, fromUrl, stored })).toEqual(fromUrl);
    expect(newBattleLoadout({ content: c, open: false, fromUrl, stored })).toEqual(fromUrl);
  });
  it('is empty where the loadouts are closed, whatever is stored', () => {
    const out = newBattleLoadout({ content: c, open: false, fromUrl: null, stored });
    expect(isEmpty(out)).toBe(true);
  });
  it('is the stored one where they are open, and the default one when nothing is stored', () => {
    expect(newBattleLoadout({ content: c, open: true, fromUrl: null, stored })).toEqual(stored);
    expect(newBattleLoadout({ content: c, open: true, fromUrl: null, stored: null })).toEqual(defaultLoadout(c));
  });
});

describe('the loadout in the address', () => {
  const c = wider();
  it('is not there when nothing names it', () => {
    expect(loadoutFromUrl('?dev=1&seed=5', c)).toEqual({ loadout: null, problem: null });
  });
  it('is read from the two lists; spaces and empty pieces do not matter', () => {
    expect(loadoutFromUrl('?perks=p1,%20p3,,&mutations=hourglass', c)).toEqual({ loadout: { perks: ['p1', 'p3'], mutations: ['hourglass'] }, problem: null });
  });
  it('takes `default` for that half of the default loadout', () => {
    expect(loadoutFromUrl('?perks=default', c).loadout).toEqual({ perks: ['p2', 'p4'], mutations: [] });
  });
  it('is the empty loadout when the list is empty, not nothing', () => {
    expect(loadoutFromUrl('?perks=', c)).toEqual({ loadout: { perks: [], mutations: [] }, problem: null });
  });
  it('is refused in the game\'s own words when the game would refuse it', () => {
    expect(loadoutFromUrl('?perks=nope', c)).toEqual({ loadout: null, problem: loadoutProblem(c, { perks: ['nope'], mutations: [] }) });
    expect(loadoutFromUrl('?perks=p1,p3,p4,p5', c).problem).toMatch(/too many perks/);
    expect(loadoutFromUrl('?perks=p1,p2', c).problem).toMatch(/two perks of one group/);
  });
  it('reads the perks of the game as it is', () => {
    const id = offered(CONTENT).perks[0];
    expect(loadoutFromUrl(`?perks=${id}`, CONTENT).loadout).toEqual({ perks: [id], mutations: [] });
  });
});

describe('the way into a new battle', () => {
  const fromUrl = { perks: [], mutations: [] };
  it('opens the choice only where the loadouts are open, the address names none and the battle gives no lessons', () => {
    for (const open of [true, false]) for (const url of [null, fromUrl]) for (const willTeach of [true, false]) {
      const want = url || !open ? 'as-before' : willTeach ? 'default' : 'screen';
      expect(onNewBattle({ open, fromUrl: url, willTeach })).toBe(want);
    }
  });
  it('«Ещё раз» opens the choice wherever the loadouts are open and the address names none', () => {
    for (const open of [true, false]) for (const url of [null, fromUrl]) {
      expect(onAgain({ open, fromUrl: url })).toBe(open && !url ? 'screen' : 'same');
    }
  });
});

describe('the mutations a land offers', () => {
  const all = Object.keys(CONTENT.mods).filter((id) => CONTENT.mods[id].kind === 'mutation');
  const march = Object.values(CONTENT.lands).find((l) => l.march)!;
  const plain = Object.values(CONTENT.lands).find((l) => !l.march)!;
  it('are all of the game on a usual land, «Цена ошибки» among them', () => {
    expect(offered(CONTENT, plain.id).mutations).toEqual(all);
    expect(all).toContain('costOfError');
  });
  it('on a land of the march leave out those that are not for it', () => {
    const there = offered(CONTENT, march.id).mutations;
    expect(there).toEqual(all.filter((id) => CONTENT.mods[id].notOnMarch !== true));
    expect(there).not.toContain('fragileKing');
  });
  it('a stored loadout is cut to the land, and to nothing while the mutations are closed', () => {
    const stored = { perks: [], mutations: ['horde', 'fragileKing'] };
    const at = { content: CONTENT, open: true, fromUrl: null, stored };
    expect(newBattleLoadout({ ...at, landId: plain.id, mutationsOpen: true }).mutations).toEqual(['horde', 'fragileKing']);
    expect(newBattleLoadout({ ...at, landId: march.id, mutationsOpen: true }).mutations).toEqual(['horde']);
    expect(newBattleLoadout({ ...at, landId: plain.id, mutationsOpen: false }).mutations).toEqual([]);
  });
  it('a battle with a mutation the land does not offer sets no record', () => {
    expect(recordable(CONTENT, { perks: [], mutations: ['fragileKing'] }, true, plain.id)).toBe(true);
    expect(recordable(CONTENT, { perks: [], mutations: ['fragileKing'] }, true, march.id)).toBe(false);
  });
});

describe('the mutations offered on a land', () => {
  it('are read from the game\'s data: a stored choice the land does not offer is dropped, and what is left is a loadout the game takes', () => {
    for (const level of ['the game']) {
      const content = CONTENT;
      for (const landId of Object.keys(content.lands)) {
        const here = offered(content, landId).mutations;
        const everything = offered(CONTENT).mutations;
        // A loadout chosen elsewhere, with every mutation the game has, as many as a loadout may hold at a time.
        for (let i = 0; i < everything.length; i += 1) {
          const stored = { perks: [], mutations: [everything[i], everything[(i + 1) % everything.length]] };
          const cut = storedOrDefault(content, stored, landId);
          expect(cut.mutations.every((id) => here.includes(id)), `${level} ${landId} ${stored.mutations.join()}`).toBe(true);
          expect(loadoutProblem(content, cut), `${level} ${landId}`).toBeNull();
          const fresh = newBattleLoadout({ content, open: true, fromUrl: null, stored, landId, mutationsOpen: true });
          expect(fresh.mutations.every((id) => here.includes(id))).toBe(true);
        }
      }
    }
    // Some land offers fewer than the game has: the rule above is not empty.
    const fewer = Object.keys(CONTENT.lands).some((landId) => offered(CONTENT, landId).mutations.length < offered(CONTENT).mutations.length);
    expect(fewer).toBe(true);
  });
});

describe('a perk a land switches off', () => {
  it('is marked as idle there, and what it forbids elsewhere stays to be built: the ban of «Орден» does not reach the land of the march', async () => {
    const { allowedVariants, createGame, createWorld } = await import('../../src/sim');
    const { idleOn } = await import('../../src/app/loadout');
    const off = Object.values(CONTENT.lands).flatMap((land) => (land.perksOff ?? []).map((perk) => ({ land: land.id, perk })));
    expect(off.length).toBeGreaterThan(0);
    for (const { land, perk } of off) {
      expect(idleOn(CONTENT, land)).toContain(perk);
      const world = createWorld(CONTENT, land);
      const plain = createGame(world, { seed: 1 });
      const withIt = createGame(world, { seed: 1, loadout: { perks: [perk], mutations: [] } });
      for (const kind of Object.keys(CONTENT.buildings) as (keyof typeof CONTENT.buildings)[]) {
        expect(allowedVariants(withIt, world, kind).map((v) => v.id), `${land} ${perk} ${kind}`).toEqual(allowedVariants(plain, world, kind).map((v) => v.id));
      }
    }
  });
});
