import { CASTLE_SPOT, type BuildingAttackDef, type VariantDef } from './defs';
import type { BuildingState, GameState } from './state';
import type { World } from './world';

/** The building on a spot, if any. Safe for any string, including names of built-in object properties. */
export function buildingAt(state: GameState, spotId: string): BuildingState | undefined {
  return Object.hasOwn(state.buildings, spotId) ? state.buildings[spotId] : undefined;
}

/**
 * Buildings in a fixed order: the castle, then the land's spots as listed. Every loop over buildings
 * goes through this, so that a battle loaded from a save behaves exactly like the one that was saved.
 */
export function buildingsInOrder(state: GameState, world: World): BuildingState[] {
  const out: BuildingState[] = [state.buildings[CASTLE_SPOT]];
  for (const spot of world.land.spots) {
    const b = buildingAt(state, spot.id);
    if (b) out.push(b);
  }
  return out;
}

export function variantOf(world: World, b: Pick<BuildingState, 'kind' | 'variantId'>): VariantDef | null {
  if (b.variantId === null) return null;
  return world.content.buildings[b.kind].variants.find((v) => v.id === b.variantId) ?? null;
}

/**
 * The shot of a building's variant as it is on this land: on a land of the march, with the form the
 * shot has for such a land (`BuildingAttackDef.march`) in place of its own numbers. Null for a variant
 * that does not shoot.
 */
export function shotOf(world: World, b: Pick<BuildingState, 'kind' | 'variantId'>): Omit<BuildingAttackDef, 'march'> | null {
  const attack = variantOf(world, b)?.attack;
  if (!attack) return null;
  const { march, ...own } = attack;
  return world.land.march && march ? { ...own, ...march } : own;
}

/** A building that exists and works: not a ruin and not knocked down tonight. */
export function isStanding(b: BuildingState): boolean {
  return !b.ruined && b.hp > 0;
}
