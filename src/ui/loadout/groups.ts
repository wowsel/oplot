/**
 * The four groups of perks: a loadout holds at most one perk of each. The group of a perk is part
 * of the game data; whoever needs it asks `groupOf`.
 */
import type { BuildingKind, Content } from '../../sim';

export type PerkGroup = 'economy' | 'king' | 'army' | 'fort';
/** The order the player sees the groups in, everywhere. */
export const GROUP_ORDER: readonly PerkGroup[] = ['economy', 'king', 'army', 'fort'];
/** A perk the data gives no group to stands apart, in a row of its own, so that nothing the data brings is lost from sight. */
export type ShownGroup = PerkGroup | 'other';

const isGroup = (v: unknown): v is PerkGroup => typeof v === 'string' && (GROUP_ORDER as readonly string[]).includes(v);

/** The group of a perk: what the game data says, and 'other' for a perk the data gives none. */
export function groupOf(content: Content, id: string): ShownGroup {
  const said = Object.hasOwn(content.mods, id) ? content.mods[id].group : undefined;
  return isGroup(said) ? said : 'other';
}

/** Of `ids`, at most one of each group: the first by the order given. Perks without a group are all kept. */
export function onePerGroup(content: Content, ids: readonly string[]): string[] {
  const taken = new Set<ShownGroup>();
  return ids.filter((id) => {
    const g = groupOf(content, id);
    if (g === 'other') return true;
    if (taken.has(g)) return false;
    taken.add(g);
    return true;
  });
}

/** The perks in the order the player sees them: by group, and within a group as the data lists them. */
export function inGroupOrder(content: Content, ids: readonly string[]): string[] {
  const order = Object.keys(content.mods);
  const rank = (id: string): number => {
    const g = groupOf(content, id);
    return (g === 'other' ? GROUP_ORDER.length : GROUP_ORDER.indexOf(g)) * 10_000 + Math.max(0, order.indexOf(id));
  };
  return [...ids].sort((a, b) => rank(a) - rank(b));
}

/** What a perk opens: the locked variants its flags unlock, each with the kind of its building, in the order of the buildings. */
export function opens(content: Content, perkId: string): { kind: BuildingKind; variantId: string }[] {
  const flags = content.mods[perkId]?.flags ?? [];
  const out: { kind: BuildingKind; variantId: string }[] = [];
  for (const [kind, def] of Object.entries(content.buildings)) {
    for (const v of def.variants) if (v.locked && flags.includes(`unlock.${v.id}`)) out.push({ kind: kind as BuildingKind, variantId: v.id });
  }
  return out;
}

/**
 * What a perk forbids: the variants its flags lock, each with the kind of its building, in the order
 * of the buildings. A variant that is locked from the start and that this perk does not open is left
 * out: nobody misses what was never offered.
 */
export function locks(content: Content, perkId: string): { kind: BuildingKind; variantId: string; whole: boolean }[] {
  const flags = content.mods[perkId]?.flags ?? [];
  const out: { kind: BuildingKind; variantId: string; whole: boolean }[] = [];
  for (const [kind, def] of Object.entries(content.buildings)) {
    // `whole`: nothing of this kind is left but what the perk itself opens — the kind is gone, not a variant of it.
    const whole = def.variants.every((v) => flags.includes(`lock.${v.id}`) || flags.includes(`unlock.${v.id}`));
    for (const v of def.variants) if (flags.includes(`lock.${v.id}`)) out.push({ kind: kind as BuildingKind, variantId: v.id, whole });
  }
  return out;
}

/** The perk of these that opened the variant; null for a variant that needs none, or that none of them opens. */
export function openerOf(content: Content, perks: readonly string[], variantId: string): string | null {
  return perks.find((id) => (content.mods[id]?.flags ?? []).includes(`unlock.${variantId}`)) ?? null;
}

/** The first sentence of a description: what the thing is for, in a line. */
export function firstSentence(desc: string): string {
  const end = desc.indexOf('. ');
  return end < 0 ? desc : desc.slice(0, end + 1);
}

/**
 * What a variant is for, in a line, from its description: the first sentence, or the one after it
 * when the first only counts heads («Двое магов.»); of a long one, the half before its semicolon.
 */
export function whatFor(desc: string): string {
  const first = firstSentence(desc);
  const line = first.length >= 20 || first.length === desc.length ? first : firstSentence(desc.slice(first.length).trim());
  // A long sentence in two halves is cut at the half: the card has room for one thought.
  const half = line.indexOf(';');
  return line.length >= 90 && half >= 20 ? `${line.slice(0, half)}.` : line;
}
