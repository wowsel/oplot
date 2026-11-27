/**
 * The choice of perks before a battle, as a plain automaton: one perk of a group at most, a group
 * may stay empty. It knows nothing of the browser; the input is never changed, a new state comes back.
 */
import { mutationScorePct, type BuildingKind, type Content, type Loadout } from '../../sim';
import { GROUP_ORDER, groupOf, locks, opens, type ShownGroup } from './groups';

export interface GroupRow {
  group: ShownGroup;
  /** The perks of the group in the order of the game data; may be none yet. */
  perks: readonly string[];
}

export interface PickRules {
  /** The four groups, always, in the order the player sees them; then the perks without a group, if there are any. */
  groups: readonly GroupRow[];
  /** The most perks a loadout may hold, by the game data. */
  max: number;
  /** The perks a first battle is offered with. */
  defaults: readonly string[];
  /** What each perk opens, by perk: the kind of the building and its variant. Only the perks that open something are here. */
  opens: Readonly<Record<string, readonly { kind: BuildingKind; variantId: string }[]>>;
  /** What each perk forbids, the same way. Only the perks that forbid something are here. */
  locks?: Readonly<Record<string, readonly { kind: BuildingKind; variantId: string; whole: boolean }[]>>;
  /**
   * The mutations of the screen, when it has them: those offered on the land in the order of the game
   * data, how many a loadout may hold, what each adds to the score in percent, and whether the player
   * has opened them (closed, the screen says how they are opened and none can be taken).
   */
  mutations?: { readonly ids: readonly string[]; readonly max: number; readonly pct: Readonly<Record<string, number>>; readonly open: boolean };
  /** The perks the land of the battle switches off: shown, and not to be taken there. Absent: none. */
  off?: readonly string[];
}

/** The tab of the mutations on a phone, beside the tabs of the groups. */
export const MUTATIONS_TAB = 'mutations';
export type Tab = ShownGroup | typeof MUTATIONS_TAB;

/** The rows of the screen from what a player is offered. */
export function rulesOf(content: Content, offered: readonly string[], defaults: readonly string[], mutations?: { ids: readonly string[]; open: boolean; /** The land the battle will be on: a mutation is worth there what the land says. */ landId?: string }, off: readonly string[] = []): PickRules {
  const groups: GroupRow[] = GROUP_ORDER.map((group) => ({ group, perks: offered.filter((id) => groupOf(content, id) === group) }));
  const other = offered.filter((id) => groupOf(content, id) === 'other');
  if (other.length > 0) groups.push({ group: 'other', perks: other });
  const limit = content.economy.loadoutLimits?.perks;
  const opened: Record<string, { kind: BuildingKind; variantId: string }[]> = {};
  const locked: Record<string, { kind: BuildingKind; variantId: string; whole: boolean }[]> = {};
  for (const id of offered) {
    const list = opens(content, id);
    if (list.length > 0) opened[id] = list;
    const shut = locks(content, id);
    if (shut.length > 0) locked[id] = shut;
  }
  const rules: PickRules = { groups, max: limit ?? groups.length, defaults: defaults.filter((id) => offered.includes(id)), opens: opened, locks: locked, ...(off.length > 0 ? { off: off.filter((id) => offered.includes(id)) } : {}) };
  if (!mutations) return rules;
  const ids = mutations.ids.filter((id) => content.mods[id]?.kind === 'mutation');
  const pct: Record<string, number> = {};
  for (const id of ids) pct[id] = mutationScorePct(content, id, mutations.landId);
  return { ...rules, mutations: { ids, max: content.economy.loadoutLimits?.mutations ?? ids.length, pct, open: mutations.open } };
}

export interface Pick {
  /** The perk taken in each group, by group; null where none is. */
  chosen: Readonly<Record<string, string | null>>;
  /** The group whose perks a phone shows. */
  tab: Tab;
  /** Grows with every refusal (the loadout is full): the screen says so for a moment. */
  refusals: number;
  /** The same for a mutation refused because the loadout holds as many as it may. */
  mutationRefusals?: number;
  /** A press on a perk the land switches off: how many there were, and the perk of the last. The screen says for a moment why nothing happened. */
  offRefusals?: number;
  offLast?: string;
  /** The perks of the loadout the screen opened with that the land switches off: they are not in it. Gone with the first press. */
  dropped?: readonly string[];
  /** The mutations taken. Where the screen offers none they are carried through untouched. */
  mutations: readonly string[];
  /**
   * Where the keys stand: a perk, or the button «В бой»; null until an arrow is pressed (the screen
   * then shows no cursor, and Enter goes into battle as the button says).
   */
  cursor: string | 'start' | null;
}

/** The mutations a player can take on this screen: none while they are closed. */
const takeable = (rules: PickRules): readonly string[] => (rules.mutations?.open ? rules.mutations.ids : []);

export type PickInput =
  /** A press on a perk: takes it in place of whatever its group held, or lets it go when it was the one taken. */
  | { kind: 'toggle'; id: string }
  | { kind: 'tab'; group: Tab }
  /** Back to the loadout a first battle is offered with. */
  | { kind: 'initial' }
  /** An arrow key: one step of the cursor, left or right between the groups, up or down within one; below the last perk is «В бой». */
  | { kind: 'move'; dx: -1 | 0 | 1; dy: -1 | 0 | 1 };

const rowOf = (rules: PickRules, id: string): GroupRow | undefined => rules.groups.find((g) => g.perks.includes(id));

function chosenFrom(rules: PickRules, perks: readonly string[]): Record<string, string | null> {
  const chosen: Record<string, string | null> = {};
  let taken = 0;
  for (const row of rules.groups) {
    // A perk the land switches off is never among those taken, wherever the list came from.
    const id = taken < rules.max ? row.perks.find((p) => perks.includes(p) && !rules.off?.includes(p)) ?? null : null;
    chosen[row.group] = id;
    if (id !== null) taken += 1;
  }
  return chosen;
}

/** The screen as it opens with a loadout: what of it is offered, one of a group; the first group in front. */
export function startPick(rules: PickRules, last: Loadout): Pick {
  // Where the screen has mutations, only those it offers and may hold are kept; closed, none.
  const m = rules.mutations;
  const mutations = m ? takeable(rules).filter((id) => last.mutations.includes(id)).slice(0, m.max) : [...last.mutations];
  // What the loadout held that the land switches off: left out, and the screen says so until the first press.
  const dropped = (rules.off ?? []).filter((id) => last.perks.includes(id));
  return { chosen: chosenFrom(rules, last.perks), tab: rules.groups[0]?.group ?? 'economy', refusals: 0, mutations, cursor: null, ...(dropped.length > 0 ? { dropped } : {}) };
}

export const pickedCount = (p: Pick): number => Object.values(p.chosen).filter((id) => id !== null).length;

/** One step of the cursor. The groups that hold no perk are stepped over. */
function moved(p: Pick, dx: number, dy: number, rules: PickRules): Pick {
  const rows = rules.groups.filter((g) => g.perks.length > 0);
  if (rows.length === 0) return { ...p, cursor: 'start' };
  const home = rows.find((g) => g.group === p.tab) ?? rows[0];
  // The row of the mutations lies between the perks and «В бой»: left and right along it, up to the perks, down to the button.
  const strip = takeable(rules);
  if (p.cursor !== null && p.cursor !== 'start' && strip.includes(p.cursor)) {
    const at = strip.indexOf(p.cursor);
    if (dx !== 0) return { ...p, cursor: strip[Math.min(strip.length - 1, Math.max(0, at + dx))] };
    return dy < 0 ? { ...p, cursor: home.perks[home.perks.length - 1] } : { ...p, cursor: 'start' };
  }
  // The first arrow shows the cursor where the eye is: on the perk taken in the group in front, or on its first.
  if (p.cursor === null) return { ...p, tab: home.group, cursor: p.chosen[home.group] ?? home.perks[0] };
  if (p.cursor === 'start') {
    if (dy < 0) return { ...p, cursor: strip.length > 0 ? strip[0] : home.perks[home.perks.length - 1] };
    return p;
  }
  const row = rowOf(rules, p.cursor) ?? home;
  const at = Math.max(0, row.perks.indexOf(p.cursor));
  if (dx !== 0) {
    const next = rows[rows.indexOf(row) + dx];
    if (!next) return p;
    return { ...p, tab: next.group, cursor: next.perks[Math.min(at, next.perks.length - 1)] };
  }
  if (dy > 0 && at === row.perks.length - 1) return { ...p, tab: row.group, cursor: strip.length > 0 ? strip[Math.min(strip.length - 1, rows.indexOf(row))] : 'start' };
  return { ...p, tab: row.group, cursor: row.perks[Math.max(0, at + dy)] };
}

export function pick(p: Pick, input: PickInput, rules: PickRules): Pick {
  switch (input.kind) {
    case 'move':
      return input.dx === 0 && input.dy === 0 ? p : moved(p, input.dx, input.dx !== 0 ? 0 : input.dy, rules);
    case 'tab':
      return rules.groups.some((g) => g.group === input.group) || (input.group === MUTATIONS_TAB && rules.mutations !== undefined) ? { ...p, tab: input.group } : p;
    case 'initial':
      return { ...p, chosen: chosenFrom(rules, rules.defaults), mutations: rules.mutations ? [] : p.mutations };
    case 'toggle': {
      if (takeable(rules).includes(input.id)) {
        if (p.cursor !== null && p.cursor !== input.id) p = { ...p, cursor: input.id };
        if (p.mutations.includes(input.id)) return { ...p, mutations: p.mutations.filter((id) => id !== input.id) };
        // One more than a loadout may hold: nothing changes, and the screen says why.
        if (p.mutations.length >= rules.mutations!.max) return { ...p, mutationRefusals: (p.mutationRefusals ?? 0) + 1 };
        return { ...p, mutations: takeable(rules).filter((id) => id === input.id || p.mutations.includes(id)) };
      }
      const row = rowOf(rules, input.id);
      if (!row) return p;
      // What was said of the loadout the screen opened with has been read by now.
      if (p.dropped) { const { dropped: _gone, ...rest } = p; p = rest; }
      // Switched off on this land: it cannot be taken, and the screen says why.
      if (rules.off?.includes(input.id)) return { ...p, tab: row.group, cursor: p.cursor !== null ? input.id : p.cursor, offRefusals: (p.offRefusals ?? 0) + 1, offLast: input.id };
      // A cursor in sight goes where the press was.
      if (p.cursor !== null && p.cursor !== input.id) p = { ...p, cursor: input.id };
      const now = p.chosen[row.group] ?? null;
      if (now === input.id) return { ...p, chosen: { ...p.chosen, [row.group]: null }, tab: row.group };
      // One more perk than the game allows: nothing changes, and the screen says why.
      if (now === null && pickedCount(p) >= rules.max) return { ...p, tab: row.group, refusals: p.refusals + 1 };
      return { ...p, chosen: { ...p.chosen, [row.group]: input.id }, tab: row.group };
    }
  }
}

/** The loadout chosen, the perks in the order of the game data. */
export function loadoutOf(p: Pick, order: readonly string[]): Loadout {
  const perks = Object.values(p.chosen).filter((id): id is string => id !== null);
  return { perks: perks.sort((a, b) => order.indexOf(a) - order.indexOf(b)), mutations: [...p.mutations] };
}

/** Whether the choice is the loadout a first battle is offered with. */
export function isInitial(p: Pick, rules: PickRules): boolean {
  const initial = chosenFrom(rules, rules.defaults);
  return rules.groups.every((g) => (p.chosen[g.group] ?? null) === initial[g.group]) && (!rules.mutations || p.mutations.length === 0);
}

/** What the mutations taken add to the score, in percent. */
export function bonusPct(p: Pick, rules: PickRules): number {
  return p.mutations.reduce((sum, id) => sum + (rules.mutations?.pct[id] ?? 0), 0);
}

export { timesOf as timesText } from '../score';
