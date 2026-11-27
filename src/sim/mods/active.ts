import { buildingsInOrder, isStanding, variantOf } from '../buildings';
import type { BuildingState, GameState } from '../state';
import type { World } from '../world';
import type { ModCtx, ModDef, Only, Subject } from './types';

export interface ActiveMod {
  def: ModDef;
  owner: BuildingState | null;
  /**
   * The one context of this modifier for as long as the list lives: none is made for every blow.
   * `activeMods` always fills it; only a list put together by hand may come without.
   */
  ctx?: ModCtx;
}

/**
 * Modifiers in force right now, in a fixed order: perks, then mutations, then the variants of
 * standing buildings in building order. Building a list is cheap but not free: a step of the night
 * builds it once and hands it down, and whoever asks many questions outside a step builds it once
 * and uses the `…In` forms of the queries.
 */
export function activeMods(state: GameState, world: World): ActiveMod[] {
  const out: ActiveMod[] = [];
  const add = (def: ModDef, owner: BuildingState | null): void => {
    out.push({ def, owner, ctx: { state, world, owner, modId: def.id, mods: out } });
  };
  // A perk the land turns off is in the loadout and has no say: its flags, rules and handlers go together.
  const off = world.land.perksOff;
  // On a land of the march a perk that has a form for it is there in that form.
  const formOf = (def: ModDef): ModDef => (world.land.march === true && def.march !== undefined ? def.march : def);
  for (const id of state.loadout.perks) if (off === undefined || !off.includes(id)) add(formOf(world.content.mods[id]), null);
  for (const id of state.loadout.mutations) add(world.content.mods[id], null);
  for (const b of buildingsInOrder(state, world)) {
    const def = isStanding(b) ? variantOf(world, b)?.mod : undefined;
    if (def) add(def, b);
  }
  return out;
}

/**
 * The modifiers of a list that are still in force: the variant of a building that fell after the list
 * was built is passed over. Every walk over a list goes through here.
 *
 * It rests on one thing: within a step of the night no building rises. Building, repair and upgrade
 * happen by day and the morning's mending comes after the step, so what is in force only shrinks, and
 * passing over the fallen owners gives exactly the list a rebuild would give.
 */
export function* inForce(mods: readonly ActiveMod[]): Iterable<ActiveMod> {
  for (const m of mods) if (m.owner === null || isStanding(m.owner)) yield m;
}

/** The context a modifier's handlers are called with: the list's own, or one made for a list put together by hand. */
export const ctxOf = (state: GameState, world: World, m: ActiveMod, mods: readonly ActiveMod[] = [m]): ModCtx =>
  m.ctx ?? { state, world, owner: m.owner, modId: m.def.id, mods };

const isUnit = (s: Subject): s is { unit: string; side: 'ally' | 'enemy' } => s !== null && 'unit' in s;
const isBuilding = (s: Subject): s is BuildingState => s !== null && 'spotId' in s;

/** Whether a rule of this modifier applies to the subject. A filter never matches a subject of another sort. */
export function applies(only: Only | undefined, m: ActiveMod, subject: Subject): boolean {
  if (!only) return true;
  if (only.owner && !(m.owner !== null && isBuilding(subject) && subject.spotId === m.owner.spotId)) return false;
  if (only.kinds && !(isBuilding(subject) && only.kinds.includes(subject.kind))) return false;
  if (only.side && !(isUnit(subject) && subject.side === only.side)) return false;
  if (only.units && !(isUnit(subject) && only.units.includes(subject.unit))) return false;
  return true;
}

/** Picks the entry for the owner's level, or for the subject's level when the modifier has no owner. */
export function byLevel<T>(value: T | readonly [T, T, T], m: ActiveMod, subject: Subject): T {
  if (!Array.isArray(value)) return value as T;
  const level = m.owner?.level ?? (isBuilding(subject) ? subject.level : undefined);
  if (level === undefined) throw new Error(`${m.def.id}: a value by level needs an owner or a building to take the level from`);
  return (value as readonly [T, T, T])[level - 1];
}
