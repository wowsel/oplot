/**
 * What has just happened that the player must not miss: a wall fell, a squad was wiped out, a
 * building of the yard was lost. Found from the events of a step; said in a short line, one at a time.
 */
import type { GameEvent, GameState, World } from '../sim';

export type NewsItem =
  | { kind: 'wall'; gateId: string | null }
  | { kind: 'squad'; barracks: string; /** The variant of the house the squad was of, where it has one: the squad is named by it. */ variant?: string }
  | { kind: 'lost'; building: string };

/** How long a line stays, and how many may wait behind it: older news is not news. */
export const NEWS_MS = 2000;
export const NEWS_WAITING = 2;

/** The buildings whose loss is said. The castle's is the end of the battle and is said by that. */
const SAID = new Set(['mill', 'mine', 'infantry', 'archers', 'tower']);

/**
 * The name a building on the spot goes by in the news: its kind, and for a house of an order — a
 * variant of a tower that keeps a squad — the variant, since nobody calls it a tower.
 */
export function saidAs(state: GameState, world: World, spotId: string): string | undefined {
  // The kind of what stands there, not of the spot: a spot may take more than one kind of building.
  const standing = Object.hasOwn(state.buildings, spotId) ? state.buildings[spotId] : undefined;
  const kind = standing?.kind ?? world.spots.get(spotId)?.kind;
  if (kind !== 'tower') return kind;
  const variantId = standing?.variantId;
  const variant = world.content.buildings.tower.variants.find((v) => v.id === variantId);
  return variant?.squad ? variant.id : kind;
}

/** The squads that have a man alive, by their barracks. */
export function squadsAlive(state: GameState): Set<string> {
  const alive = new Set<string>();
  for (const u of state.units) if (u.soldier && u.hp > 0) alive.add(u.soldier.squad);
  return alive;
}

/**
 * The news in the events of a step. `before` holds the squads that had a man alive before it; a
 * squad whose barracks fell on the same step is not said twice.
 */
export function newsOf(events: readonly GameEvent[], state: GameState, world: World, before: ReadonlySet<string>): NewsItem[] {
  const news: NewsItem[] = [];
  const fallen = new Set<string>();
  let died = false;
  for (const e of events) {
    if (e.type === 'unitDied') died = true;
    if (e.type !== 'buildingDestroyed') continue;
    fallen.add(e.spotId);
    const kind = (Object.hasOwn(state.buildings, e.spotId) ? state.buildings[e.spotId].kind : undefined) ?? world.spots.get(e.spotId)?.kind;
    if (kind === 'wall') news.push({ kind: 'wall', gateId: world.land.lanes.find((l) => l.wallSpotId === e.spotId)?.gateId ?? null });
    else if (kind && SAID.has(kind)) news.push({ kind: 'lost', building: saidAs(state, world, e.spotId) ?? kind });
  }
  if (died) {
    const now = squadsAlive(state);
    for (const spotId of before) {
      if (now.has(spotId) || fallen.has(spotId)) continue;
      const variant = (Object.hasOwn(state.buildings, spotId) ? state.buildings[spotId] : undefined)?.variantId ?? undefined;
      news.push({ kind: 'squad', barracks: saidAs(state, world, spotId) ?? 'infantry', ...(variant ? { variant } : {}) });
    }
  }
  return news;
}
