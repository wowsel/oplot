import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { loadoutProblem, mutationScorePct, scoreBonusPct, type Content, type ModDef } from '../../src/sim';
import { GROUP_ORDER, groupOf, inGroupOrder, onePerGroup } from '../../src/ui/loadout/groups';
import { offered } from '../../src/app/loadout';
import { bonusPct, isInitial, loadoutOf, pick, pickedCount, rulesOf, startPick, timesText, type Pick, type PickInput } from '../../src/ui/loadout/pick';

/** Game data with perks in every group but one, one perk without a group, and a limit of three. */
function wide(max = 4): Content {
  const groups: Record<string, string | undefined> = { k1: 'king', e1: 'economy', k2: 'king', a1: 'army', k3: 'king', x1: undefined };
  const mods: Record<string, ModDef> = {};
  for (const [id, group] of Object.entries(groups)) mods[id] = { id, kind: 'perk', ...(group ? { group } : {}) } as ModDef;
  return { ...CONTENT, mods, economy: { ...CONTENT.economy, loadoutLimits: { perks: max, mutations: 3 }, defaultLoadout: { perks: ['k2', 'a1'], mutations: [] } } };
}
const PERKS = Object.keys(CONTENT.mods).filter((id) => CONTENT.mods[id].kind === 'perk');
const ORDER = ['k1', 'e1', 'k2', 'a1', 'k3', 'x1'];
const rulesFor = (c: Content) => rulesOf(c, ORDER, c.economy.defaultLoadout?.perks ?? []);
const deepFreeze = <T>(v: T): T => {
  if (typeof v === 'object' && v !== null) { Object.values(v).forEach(deepFreeze); Object.freeze(v); }
  return v;
};

describe('the groups of perks', () => {
  it('are four, and every perk of the game today has one', () => {
    expect(GROUP_ORDER).toEqual(['economy', 'king', 'army', 'fort']);
    // The mods of the game are perks and, after them, mutations: only a perk has a group.
    for (const id of PERKS) expect(GROUP_ORDER as readonly string[], id).toContain(groupOf(CONTENT, id));
  });
  it('come from the game data when the data has them, and are «other» for a perk without one', () => {
    const c = wide();
    expect(groupOf(c, 'k1')).toBe('king');
    expect(groupOf(c, 'x1')).toBe('other');
    expect(groupOf(c, 'nope')).toBe('other');
    // What the data says wins over the stand-in table.
    const moved = { ...CONTENT, mods: { royalBow: { id: 'royalBow', kind: 'perk', group: 'fort' } as ModDef } };
    expect(groupOf(moved, 'royalBow')).toBe('fort');
  });
  it('keep one perk of a group, the first given; and put perks in the order the player sees', () => {
    const c = wide();
    expect(onePerGroup(c, ['k2', 'a1', 'k1', 'x1'])).toEqual(['k2', 'a1', 'x1']);
    expect(inGroupOrder(c, ['x1', 'a1', 'k3', 'k1', 'e1'])).toEqual(['e1', 'k1', 'k3', 'a1', 'x1']);
  });
});

describe('the rows of the screen', () => {
  it('are the four groups always, even the empty ones, and a fifth only for perks without a group', () => {
    const rules = rulesFor(wide());
    expect(rules.groups).toEqual([
      { group: 'economy', perks: ['e1'] }, { group: 'king', perks: ['k1', 'k2', 'k3'] }, { group: 'army', perks: ['a1'] },
      { group: 'fort', perks: [] }, { group: 'other', perks: ['x1'] },
    ]);
    expect(rules.max).toBe(4);
    const today = rulesOf(CONTENT, PERKS, []);
    expect(today.groups.map((g) => g.group)).toEqual(GROUP_ORDER);
    expect(today.groups.flatMap((g) => g.perks).sort()).toEqual([...PERKS].sort());
    // What the screen is really given holds no mutation.
    const shown = rulesOf(CONTENT, offered(CONTENT).perks, []).groups.flatMap((g) => g.perks);
    expect(shown.filter((id) => CONTENT.mods[id].kind !== 'perk')).toEqual([]);
    expect(Object.values(CONTENT.mods).some((m) => m.kind === 'mutation')).toBe(true);
  });
});

describe('the choice', () => {
  const c = wide();
  const rules = rulesFor(c);
  const run = (p: Pick, ...inputs: PickInput[]): Pick => inputs.reduce((s, i) => pick(s, i, rules), p);
  const open = (perks: string[] = []) => startPick(rules, { perks, mutations: [] });

  it('opens with the loadout given, one of a group', () => {
    expect(open(['k2', 'a1']).chosen).toEqual({ economy: null, king: 'k2', army: 'a1', fort: null, other: null });
    expect(open(['k3', 'k1']).chosen.king).toBe('k1');
    expect(open().tab).toBe('economy');
  });
  it('takes a perk, puts another of the group in its place, and lets it go on a second press', () => {
    let p = run(open(), { kind: 'toggle', id: 'k1' });
    expect(p.chosen.king).toBe('k1');
    expect(p.tab).toBe('king');
    p = run(p, { kind: 'toggle', id: 'k3' });
    expect(p.chosen.king).toBe('k3');
    expect(pickedCount(p)).toBe(1);
    p = run(p, { kind: 'toggle', id: 'k3' });
    expect(p.chosen.king).toBeNull();
    expect(run(p, { kind: 'toggle', id: 'nope' })).toBe(p);
  });
  it('refuses one more than the game allows, and takes it once another is let go', () => {
    const tight = rulesFor(wide(2));
    let p = startPick(tight, { perks: ['k1', 'a1'], mutations: [] });
    const full = pick(p, { kind: 'toggle', id: 'e1' }, tight);
    expect(full.chosen).toEqual(p.chosen);
    expect(full.refusals).toBe(1);
    // Another of a group already held is not one more.
    expect(pick(p, { kind: 'toggle', id: 'k2' }, tight).chosen.king).toBe('k2');
    p = pick(pick(p, { kind: 'toggle', id: 'a1' }, tight), { kind: 'toggle', id: 'e1' }, tight);
    expect(p.chosen.economy).toBe('e1');
  });
  it('goes back to the first loadout, and knows when it is there', () => {
    const p = open(['k2', 'a1']);
    expect(isInitial(p, rules)).toBe(true);
    const changed = run(p, { kind: 'toggle', id: 'e1' });
    expect(isInitial(changed, rules)).toBe(false);
    expect(isInitial(run(changed, { kind: 'initial' }), rules)).toBe(true);
  });
  it('shows the group asked for, and no group that is not there', () => {
    expect(run(open(), { kind: 'tab', group: 'fort' }).tab).toBe('fort');
    const noOther = rulesOf(c, ['k1'], []);
    const p = startPick(noOther, { perks: [], mutations: [] });
    expect(pick(p, { kind: 'tab', group: 'other' }, noOther)).toBe(p);
  });
  it('gives a loadout the game accepts after any presses, in the order of the data, and never changes its input', () => {
    let seed = 12345;
    const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    let p = deepFreeze(open(['k2']));
    for (let i = 0; i < 200; i += 1) {
      const input: PickInput = rnd(10) === 0 ? { kind: 'initial' } : rnd(5) === 0 ? { kind: 'tab', group: GROUP_ORDER[rnd(4)] } : { kind: 'toggle', id: ORDER[rnd(ORDER.length)] };
      p = deepFreeze(pick(p, input, rules));
      const out = loadoutOf(p, ORDER);
      expect(loadoutProblem(c, out)).toBeNull();
      expect(out.perks).toEqual([...out.perks].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)));
      expect(onePerGroup(c, out.perks)).toEqual(out.perks);
    }
  });
  it('carries the mutations of the loadout through', () => {
    const p = startPick(rules, { perks: [], mutations: ['m'] });
    expect(loadoutOf(pick(p, { kind: 'toggle', id: 'k1' }, rules), ORDER)).toEqual({ perks: ['k1'], mutations: ['m'] });
  });
});

describe('the cursor of the keys on the screen of perks', () => {
  const rules = rulesFor(wide());
  const go = (p: Pick, ...steps: [number, number][]): Pick =>
    steps.reduce((q, [dx, dy]) => pick(q, { kind: 'move', dx: dx as -1 | 0 | 1, dy: dy as -1 | 0 | 1 }, rules), p);
  const start = (): Pick => startPick(rules, { perks: ['k2', 'a1'], mutations: [] });

  it('is not shown until an arrow is pressed, and then stands in the group in front', () => {
    expect(start().cursor).toBeNull();
    // The first group is the economy: nothing is taken there, the cursor comes to its first perk.
    expect(go(start(), [1, 0]).cursor).toBe('e1');
    expect(go(start(), [0, 1]).cursor).toBe('e1');
  });

  it('walks right and left between the groups, over a group with no perks, and stops at the edges', () => {
    let p = go(start(), [1, 0], [1, 0]);
    expect([p.cursor, p.tab]).toEqual(['k1', 'king']);
    p = go(p, [0, 1], [0, 1]);
    expect(p.cursor).toBe('k3');
    // To the army, which has one perk: the cursor keeps as low as the group goes.
    p = go(p, [1, 0]);
    expect([p.cursor, p.tab]).toEqual(['a1', 'army']);
    // The forts are empty: the next step is the perks without a group; then the edge.
    p = go(p, [1, 0]);
    expect(p.cursor).toBe('x1');
    expect(go(p, [1, 0]).cursor).toBe('x1');
    expect(go(start(), [1, 0], [-1, 0], [-1, 0]).cursor).toBe('e1');
  });

  it('goes down to «В бой» below the last perk, and up from it back into the group', () => {
    let p = go(start(), [1, 0], [1, 0], [0, 1], [0, 1], [0, 1]);
    expect(p.cursor).toBe('start');
    expect(go(p, [0, 1]).cursor).toBe('start');
    expect(go(p, [1, 0]).cursor).toBe('start');
    p = go(p, [0, -1]);
    expect(p.cursor).toBe('k3');
    expect(go(p, [0, -1], [0, -1], [0, -1]).cursor).toBe('k1');
  });

  it('changes nothing of the choice, and follows a press on a perk once it is shown', () => {
    const p = go(start(), [1, 0], [1, 0], [0, 1]);
    expect(p.chosen).toEqual(start().chosen);
    expect(pick(p, { kind: 'toggle', id: 'a1' }, rules).cursor).toBe('a1');
    expect(pick(start(), { kind: 'toggle', id: 'a1' }, rules).cursor).toBeNull();
  });

  it('never changes its input', () => {
    const p = deepFreeze(go(start(), [1, 0]));
    expect(() => go(p, [1, 0], [0, 1], [0, 1], [0, 1], [0, 1], [0, -1], [-1, 0])).not.toThrow();
  });
});

describe('the mutations of the screen', () => {
  const MUTS = Object.keys(CONTENT.mods).filter((id) => CONTENT.mods[id].kind === 'mutation');
  const rules = rulesOf(CONTENT, PERKS, [], { ids: MUTS, open: true });
  const shut = rulesOf(CONTENT, PERKS, [], { ids: MUTS, open: false });
  const open = (mutations: string[] = []) => startPick(rules, { perks: [], mutations });
  const tap = (p: Pick, id: string) => pick(p, { kind: 'toggle', id }, rules);

  it('are those the game has, each with what it adds to the score, three at the most', () => {
    expect(rules.mutations?.ids).toEqual(MUTS);
    expect(MUTS.length).toBeGreaterThanOrEqual(6);
    expect(rules.mutations?.max).toBe(CONTENT.economy.loadoutLimits?.mutations);
    for (const id of MUTS) expect(rules.mutations?.pct[id], id).toBe(CONTENT.mods[id].scorePct);
  });
  it('are worth on a land what that land says, and the sum follows', () => {
    // A land that names its own figure for a mutation: the tiles and the multiplier show that one.
    const own = Object.values(CONTENT.lands).filter((l) => Object.keys(l.mutationScore ?? {}).length > 0);
    expect(own.length).toBeGreaterThan(0);
    for (const land of own) {
      const there = rulesOf(CONTENT, PERKS, [], { ids: MUTS, open: true, landId: land.id });
      for (const id of MUTS) expect(there.mutations?.pct[id], `${land.id} ${id}`).toBe(mutationScorePct(CONTENT, id, land.id));
      const named = Object.keys(land.mutationScore ?? {}).filter((id) => MUTS.includes(id));
      expect(named.some((id) => there.mutations?.pct[id] !== rules.mutations?.pct[id]), land.id).toBe(true);
      const taken = named.slice(0, there.mutations?.max ?? 1);
      expect(bonusPct(startPick(there, { perks: [], mutations: taken }), there)).toBe(scoreBonusPct(CONTENT, { mutations: taken }, land.id));
    }
    // A land that names none shows the mutations' own.
    const plain = Object.values(CONTENT.lands).find((l) => !l.mutationScore);
    if (plain) for (const id of MUTS) expect(rulesOf(CONTENT, PERKS, [], { ids: MUTS, open: true, landId: plain.id }).mutations?.pct[id]).toBe(CONTENT.mods[id].scorePct);
  });
  it('are taken and let go by a press, kept in the order of the data', () => {
    let p = tap(tap(open(), MUTS[2]), MUTS[0]);
    expect(p.mutations).toEqual([MUTS[0], MUTS[2]]);
    p = tap(p, MUTS[0]);
    expect(p.mutations).toEqual([MUTS[2]]);
    expect(loadoutOf(p, Object.keys(CONTENT.mods)).mutations).toEqual([MUTS[2]]);
  });
  it('refuse the fourth, and say so', () => {
    let p = open(MUTS.slice(0, 3));
    p = tap(p, MUTS[3]);
    expect(p.mutations).toEqual(MUTS.slice(0, 3));
    expect(p.mutationRefusals).toBe(1);
    expect(tap(p, MUTS[1]).mutations).toEqual([MUTS[0], MUTS[2]]);
  });
  it('add up to the multiplier of the score', () => {
    const p = open([MUTS[0], MUTS[1]]);
    const sum = (CONTENT.mods[MUTS[0]].scorePct ?? 0) + (CONTENT.mods[MUTS[1]].scorePct ?? 0);
    expect(bonusPct(p, rules)).toBe(sum);
    expect(timesText(60)).toBe('×1,6');
    expect(timesText(0)).toBe('×1');
    expect(timesText(130)).toBe('×2,3');
  });
  it('closed, none is kept of a stored loadout and none can be taken', () => {
    const p = startPick(shut, { perks: [], mutations: MUTS.slice(0, 2) });
    expect(p.mutations).toEqual([]);
    expect(pick(p, { kind: 'toggle', id: MUTS[0] }, shut).mutations).toEqual([]);
  });
  it('one the land does not offer is dropped from a stored loadout', () => {
    const few = rulesOf(CONTENT, PERKS, [], { ids: MUTS.slice(0, 2), open: true });
    expect(startPick(few, { perks: [], mutations: [MUTS[0], MUTS[4]] }).mutations).toEqual([MUTS[0]]);
  });
  it('the cursor goes down from the last perk of a group into their row, along it, and on to «В бой»', () => {
    const last = rules.groups[0].perks[rules.groups[0].perks.length - 1];
    let p: Pick = { ...open(), cursor: last };
    p = pick(p, { kind: 'move', dx: 0, dy: 1 }, rules);
    expect(p.cursor).toBe(MUTS[0]);
    p = pick(p, { kind: 'move', dx: 1, dy: 0 }, rules);
    expect(p.cursor).toBe(MUTS[1]);
    expect(pick(p, { kind: 'move', dx: 0, dy: -1 }, rules).cursor).toBe(last);
    p = pick(p, { kind: 'move', dx: 0, dy: 1 }, rules);
    expect(p.cursor).toBe('start');
    expect(pick(p, { kind: 'move', dx: 0, dy: -1 }, rules).cursor).toBe(MUTS[0]);
  });
  it('closed, the cursor goes as before: from the last perk to «В бой»', () => {
    const last = shut.groups[0].perks[shut.groups[0].perks.length - 1];
    expect(pick({ ...startPick(shut, { perks: [], mutations: [] }), cursor: last }, { kind: 'move', dx: 0, dy: 1 }, shut).cursor).toBe('start');
  });
  it('«Начальный набор» lets them all go', () => {
    const p = pick(open(MUTS.slice(0, 2)), { kind: 'initial' }, rules);
    expect(p.mutations).toEqual([]);
    expect(isInitial(p, rules)).toBe(true);
    expect(isInitial(open([MUTS[0]]), rules)).toBe(false);
  });
});

describe('a perk the land switches off', () => {
  // Whatever the land names: here the last perk of the second group, on a screen of the game's own perks.
  const base = rulesOf(CONTENT, PERKS, []);
  const row = base.groups.find((g) => g.perks.length > 1) ?? base.groups[0];
  const gone = row.perks[row.perks.length - 1];
  const other = row.perks[0];
  const rules = rulesOf(CONTENT, PERKS, [gone], undefined, [gone]);
  const tap = (p: Pick, id: string) => pick(p, { kind: 'toggle', id }, rules);

  it('is on the screen and cannot be taken: a press changes nothing and is counted, with the perk pressed', () => {
    expect(rules.off).toEqual([gone]);
    expect(rules.groups.flatMap((g) => g.perks)).toContain(gone);
    const p0 = startPick(rules, { perks: [], mutations: [] });
    const p1 = tap(p0, gone);
    expect(p1.chosen).toEqual(p0.chosen);
    expect(p1.offRefusals).toBe(1);
    expect(p1.offLast).toBe(gone);
    expect(loadoutOf(tap(p1, gone), Object.keys(CONTENT.mods)).perks).toEqual([]);
    // The others of its group are taken as ever.
    expect(loadoutOf(tap(p1, other), Object.keys(CONTENT.mods)).perks).toEqual([other]);
  });

  it('is left out of a loadout that carried it, and the screen is told which; the first press takes the word away', () => {
    const p = startPick(rules, { perks: [gone], mutations: [] });
    expect(loadoutOf(p, Object.keys(CONTENT.mods)).perks).toEqual([]);
    expect(p.dropped).toEqual([gone]);
    expect(tap(p, other).dropped).toBeUndefined();
    // A loadout without it says nothing; the first choice of the game is cut the same way.
    expect(startPick(rules, { perks: [other], mutations: [] }).dropped).toBeUndefined();
    expect(loadoutOf(pick(tap(p, other), { kind: 'initial' }, rules), Object.keys(CONTENT.mods)).perks).not.toContain(gone);
  });

  it('where no land switches anything off, nothing of this is there', () => {
    expect(base.off).toBeUndefined();
    expect(pick(startPick(base, { perks: [], mutations: [] }), { kind: 'toggle', id: gone }, base).offRefusals).toBeUndefined();
  });
});
