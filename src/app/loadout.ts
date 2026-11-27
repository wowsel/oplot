/**
 * The loadout of a battle — the perks and mutations it is played with — as the app decides on it:
 * what a player is offered, what a stored choice is worth, where a new battle takes its loadout
 * from, and whether a battle with it may set a record. Plain functions: tested without a browser.
 */
import { loadoutProblem, offeredMutations, type Content, type Loadout } from '../sim';
import { onePerGroup } from '../ui/loadout/groups';

export const EMPTY_LOADOUT: Loadout = { perks: [], mutations: [] };

export const isEmpty = (loadout: Loadout): boolean => loadout.perks.length === 0 && loadout.mutations.length === 0;

/**
 * Perks that only open variants of buildings which are not in the game yet. Such a perk would do
 * nothing, so it is not offered, even should it turn up in the data before its variants.
 */
// The one flag that keeps a perk from the player: name it here (as 'order' was, while its view was unfinished) and neither the loadout nor a stored one offers it.
export const HIDDEN_PERKS: readonly string[] = [];
/** Mutations the game cannot show yet (the timer of the day, the leaders of a pack): never offered to a player. */
export const HIDDEN_MUTATIONS: readonly string[] = ['hourglass', 'packLeaders'];

const idsOf = (content: Content, kind: 'perk' | 'mutation', hidden: readonly string[]): string[] =>
  Object.keys(content.mods).filter((id) => content.mods[id].kind === kind && !hidden.includes(id));

/**
 * What a player may choose from, in the order of the game data. With the land named, the mutations are
 * those the game offers on it (a land of the march leaves some out); without it, all of them.
 */
export function offered(content: Content, landId?: string): Loadout {
  const mutations = landId !== undefined && Object.hasOwn(content.lands, landId)
    ? offeredMutations(content, landId).filter((id) => !HIDDEN_MUTATIONS.includes(id))
    : idsOf(content, 'mutation', HIDDEN_MUTATIONS);
  return { perks: idsOf(content, 'perk', HIDDEN_PERKS), mutations };
}

/**
 * The perks and mutations that change nothing on a land: those the land names as idle, and those it
 * switches off. The screen of a loadout marks them («на этой земле не действует») and forbids none.
 */
export function idleOn(content: Content, landId: string): string[] {
  const land = Object.hasOwn(content.lands, landId) ? content.lands[landId] : undefined;
  if (!land) return [];
  const named = new Set([...(land.idle ?? []), ...(land.perksOff ?? [])]);
  return Object.keys(content.mods).filter((id) => named.has(id));
}

/** The most a loadout may hold; the data may leave the limits out, and then there are none. */
export function limitsOf(content: Content): { perks: number; mutations: number } {
  const limits = content.economy.loadoutLimits;
  return { perks: limits?.perks ?? Number.POSITIVE_INFINITY, mutations: limits?.mutations ?? Number.POSITIVE_INFINITY };
}

/** Keeps of `ids` what is offered, once each, in the order of the data, and no more than `max`. */
function cleaned(ids: readonly string[], from: readonly string[], max: number): string[] {
  return from.filter((id) => ids.includes(id)).slice(0, max);
}

/** The same for perks, of which a loadout holds one of a group at most. */
function cleanedPerks(content: Content, ids: readonly string[], from: readonly string[], max: number): string[] {
  return onePerGroup(content, from.filter((id) => ids.includes(id))).slice(0, max);
}

/** The loadout the game data gives a first battle, cut to what is offered and allowed. */
export function defaultLoadout(content: Content): Loadout {
  const all = offered(content);
  const limits = limitsOf(content);
  const given = content.economy.defaultLoadout;
  return {
    perks: cleanedPerks(content, given?.perks ?? [], all.perks, limits.perks),
    mutations: cleaned(given?.mutations ?? [], all.mutations, limits.mutations),
  };
}

/**
 * The loadout to open the choice with: what was stored, without anything the game no longer offers.
 * Nothing stored, or nothing left of it, is the default loadout; a choice of nothing stays nothing.
 */
export function storedOrDefault(content: Content, stored: { perks: readonly string[]; mutations: readonly string[] } | null, landId?: string): Loadout {
  if (stored === null) return defaultLoadout(content);
  const all = offered(content, landId);
  const limits = limitsOf(content);
  const out: Loadout = {
    perks: cleanedPerks(content, stored.perks, all.perks, limits.perks),
    mutations: cleaned(stored.mutations, all.mutations, limits.mutations),
  };
  const wasEmpty = stored.perks.length === 0 && stored.mutations.length === 0;
  return isEmpty(out) && !wasEmpty ? defaultLoadout(content) : out;
}

/** Whether a player could have chosen this loadout on the screen: the game accepts it and all of it is offered. */
export function playerCould(content: Content, loadout: Loadout, landId?: string): boolean {
  if (loadoutProblem(content, loadout, landId) !== null) return false;
  const all = offered(content, landId);
  if (onePerGroup(content, loadout.perks).length !== loadout.perks.length) return false;
  return loadout.perks.every((id) => all.perks.includes(id)) && loadout.mutations.every((id) => all.mutations.includes(id));
}

/**
 * Whether a battle with this loadout may set a record on this page. Where the loadouts are closed
 * only the empty one may: anything else came from the developer's address line.
 */
export function recordable(content: Content, loadout: Loadout, open: boolean, landId?: string): boolean {
  return playerCould(content, loadout, landId) && (open || isEmpty(loadout));
}

/** The loadout of a new battle nobody chose on the screen. */
export function newBattleLoadout(at: {
  content: Content; open: boolean; fromUrl: Loadout | null; stored: { perks: readonly string[]; mutations: readonly string[] } | null;
  /** The land of the battle, and whether the player has opened the mutations: a stored loadout is cut to both. */
  landId?: string; mutationsOpen?: boolean;
}): Loadout {
  if (at.fromUrl) return at.fromUrl;
  if (!at.open) return EMPTY_LOADOUT;
  const loadout = storedOrDefault(at.content, at.stored, at.landId);
  return at.mutationsOpen === false ? { perks: loadout.perks, mutations: [] } : loadout;
}

/**
 * The loadout the developer names in the address: `perks=a,b&mutations=x`; `default` stands for
 * that half of the default loadout. Null when neither is named. A loadout the game refuses comes
 * back as the problem, in the game's own words.
 */
export function loadoutFromUrl(search: string, content: Content): { loadout: Loadout | null; problem: string | null } {
  const params = new URLSearchParams(search);
  const perks = params.get('perks');
  const mutations = params.get('mutations');
  if (perks === null && mutations === null) return { loadout: null, problem: null };
  const given = content.economy.defaultLoadout;
  const read = (text: string | null, half: readonly string[]): string[] => {
    if (text === null) return [];
    const ids = text.split(',').map((s) => s.trim()).filter((s) => s !== '');
    return ids.flatMap((id) => (id === 'default' ? [...half] : [id]));
  };
  const loadout: Loadout = { perks: read(perks, given?.perks ?? []), mutations: read(mutations, given?.mutations ?? []) };
  const problem = loadoutProblem(content, loadout);
  return problem ? { loadout: null, problem } : { loadout, problem: null };
}

/** What «В бой» on a land's card does: opens the choice, starts the battle of the lessons ('default': without the choice, and without perks), or starts as it did before there were loadouts. */
export function onNewBattle(at: { open: boolean; fromUrl: Loadout | null; willTeach: boolean }): 'screen' | 'default' | 'as-before' {
  if (at.fromUrl || !at.open) return 'as-before';
  return at.willTeach ? 'default' : 'screen';
}

/**
 * What «Ещё раз» does: where the loadouts are open, the choice — with the loadout of the battle just
 * played already picked, so that «В бой» plays it again at once; elsewhere the same battle again.
 */
export function onAgain(at: { open: boolean; fromUrl: Loadout | null }): 'screen' | 'same' {
  return at.open && !at.fromUrl ? 'screen' : 'same';
}
