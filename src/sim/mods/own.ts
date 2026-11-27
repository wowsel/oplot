import type { Content } from '../defs';
import type { Loadout } from '../state';
import type { Json } from './types';

/** Whether a modifier has no place on this land: one that is not for a march, on a land of the march. */
const offLand = (content: Content, id: string, landId: string | undefined): boolean =>
  landId !== undefined && content.mods[id].notOnMarch === true && content.lands[landId]?.march === true;

/**
 * The mutations a battle on this land may take, in the order of the game's data. A land of the march
 * leaves out those that are not for it. The screen of the loadout shows these and no list of its own.
 */
export function offeredMutations(content: Content, landId: string): string[] {
  return Object.values(content.mods).filter((m) => m.kind === 'mutation' && !offLand(content, m.id, landId)).map((m) => m.id);
}

/**
 * What one mutation adds to the score of every night on this land, in percent: the land's own figure
 * for it where it names one (`LandDef.mutationScore`), the mutation's otherwise. The one place the
 * figure is read: the night's score, and whatever shows a mutation's worth to the player.
 */
export function mutationScorePct(content: Content, mutationId: string, landId?: string): number {
  const own = landId === undefined ? undefined : content.lands[landId]?.mutationScore?.[mutationId];
  return own ?? content.mods[mutationId]?.scorePct ?? 0;
}

/** What the loadout's mutations add to the score of every night on this land, in percent: the sum of theirs. */
export function scoreBonusPct(content: Content, loadout: { readonly mutations: readonly string[] }, landId?: string): number {
  let pct = 0;
  for (const id of loadout.mutations) pct += mutationScorePct(content, id, landId);
  return pct;
}

/**
 * The first problem with a loadout, or null when it is fine. In this order: an unknown id; one listed
 * twice; a modifier in the wrong half (a kind is checked only where it is declared); two perks of one
 * group; more than the limits allow; when the land is named, a mutation that is not for it.
 */
export function loadoutProblem(content: Content, loadout: Loadout, landId?: string): string | null {
  const ids = [...loadout.perks, ...loadout.mutations];
  for (const id of ids) {
    if (!Object.hasOwn(content.mods, id)) return `unknown modifier: ${id}`;
  }
  if (new Set(ids).size !== ids.length) return 'a modifier is listed twice';
  const kindOf = (id: string): string | undefined => content.mods[id].kind;
  for (const id of loadout.perks) if (kindOf(id) !== undefined && kindOf(id) !== 'perk') return `${id} is not a perk`;
  for (const id of loadout.mutations) if (kindOf(id) !== undefined && kindOf(id) !== 'mutation') return `${id} is not a mutation`;
  const taken = new Map<string, string>();
  for (const id of loadout.perks) {
    const group = content.mods[id].group;
    if (group === undefined) continue;
    const other = taken.get(group);
    if (other !== undefined) return `two perks of one group (${group}): ${other} and ${id}`;
    taken.set(group, id);
  }
  const limits = content.economy.loadoutLimits;
  if (limits?.perks !== undefined && loadout.perks.length > limits.perks) return `too many perks: ${loadout.perks.length}, at most ${limits.perks}`;
  if (limits && loadout.mutations.length > limits.mutations) return `too many mutations: ${loadout.mutations.length}, at most ${limits.mutations}`;
  for (const id of loadout.mutations) if (offLand(content, id, landId)) return `${id} is not for the land ${landId}`;
  return null;
}

/** The same loadout with perks and mutations in the order the game data lists them. */
export function inContentOrder(content: Content, loadout: Loadout): Loadout {
  const order = Object.keys(content.mods);
  const sorted = (ids: readonly string[]) => [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return { perks: sorted(loadout.perks), mutations: sorted(loadout.mutations) };
}

/** The starting cells of the loadout's modifiers that keep a state of their own. */
export function initialModState(content: Content, loadout: Loadout): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const id of [...loadout.perks, ...loadout.mutations]) {
    const own = content.mods[id].ownState;
    if (own) out[id] = own.initial();
  }
  return out;
}

/** Whether stored cells match the loadout exactly: one valid cell per modifier that keeps a state, and nothing else. */
export function isValidModState(content: Content, loadout: Loadout, raw: Record<string, unknown>): boolean {
  const expected = [...loadout.perks, ...loadout.mutations].filter((id) => content.mods[id].ownState);
  const keys = Object.keys(raw);
  if (keys.length !== expected.length) return false;
  return expected.every((id) => Object.hasOwn(raw, id) && content.mods[id].ownState!.isValid(raw[id]));
}
