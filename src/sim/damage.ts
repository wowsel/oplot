import { buildingAt } from './buildings';
import type { ActiveMod } from './mods/active';
import { interceptBuildingDamage } from './mods/hooks';
import type { DamageType } from './defs';
import { emit, type DamageSource, type GameState } from './state';
import type { World } from './world';

/** Takes health off a building. At zero it is knocked down for the rest of the night. */
export function damageBuilding(
  state: GameState, world: World, spotId: string, amount: number, source: DamageSource, mods?: readonly ActiveMod[],
): void {
  const b = buildingAt(state, spotId);
  // `!(amount > 0)` also stops NaN, which would otherwise make the building unkillable.
  if (!b || b.hp <= 0 || !(amount > 0)) return;
  // Modifiers may weaken or cancel the hit before any health is taken.
  const taken = interceptBuildingDamage(state, world, { building: b, amount, source }, mods);
  if (!(taken > 0)) return;
  b.hp = Math.max(0, b.hp - taken);
  if (b.hp === 0) {
    b.destroyedTonight = true;
    emit(state, { type: 'buildingDestroyed', spotId, source });
  }
}

/** A blow of the given type on a building: what the damage table lets through to a structure is taken off. */
export function hitBuilding(
  state: GameState, world: World, spotId: string, amount: number, damageType: DamageType, source: DamageSource, mods?: readonly ActiveMod[],
): void {
  damageBuilding(state, world, spotId, amount * world.content.combat.damageTable[damageType].structure, source, mods);
}
