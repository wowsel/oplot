/**
 * «Колья». An enemy that strikes a wall is hurt by it: piercing damage, more of it the higher the
 * wall's level. The blow on the wall lands as it would.
 */
import type { DamageType, PerLevel } from '../../sim/defs';
import { isStanding } from '../../sim/buildings';
import type { ModDef } from '../../sim/mods/types';
import { ticks } from '../../sim/time';
import { damageUnit, nearestEnemies, unitById } from '../../sim/units';
import { footprintOf } from '../../sim/world';

export const STAKES: { damage: PerLevel; damageType: DamageType } = { damage: [2, 3, 4], damageType: 'piercing' };

// A cell from the tower's walls, 1, 2 and 3 a second (50 seeds): towers by their places keep 83% of the castle
// with infantry for 70 and 25% without it for 17; arrow towers alone win 36% of their battles for none. (With the
// wall's own 2, 3 and 4 they won 78%.)
export const STAKES_MARCH: { radius: number; damage: PerLevel } = { radius: 1, damage: [1, 2, 3] };

/**
 * On a land of the march there is no wall to strike: there the stakes stand along the road by every
 * tower, and an enemy within `radius` cells of a tower's walls is hurt once a second — piercing, more
 * of it the higher the tower. Those that fly pass over them.
 */
export const stakesMarch = (radius: number, damage: PerLevel): ModDef => ({
  id: 'stakes',
  kind: 'perk',
  group: 'fort',
  onStep({ state, world, modId, mods }) {
    if (state.tick % ticks(1) !== 0) return;
    for (const b of Object.values(state.buildings)) {
      if (b.kind !== 'tower' || b.level < 1 || !isStanding(b)) continue;
      const walls = footprintOf(world, b.spotId);
      if (!walls) continue;
      for (const u of nearestEnemies(state, world, walls, { range: radius, count: Infinity })) {
        damageUnit(state, world, u.id, damage[b.level - 1], STAKES.damageType, { modId, via: 'effect' }, mods);
      }
    }
  },
});

export const STAKES_PERK: ModDef = {
  id: 'stakes',
  kind: 'perk',
  group: 'fort',
  march: stakesMarch(STAKES_MARCH.radius, STAKES_MARCH.damage),
  // Called from inside the blow on the wall, with the step's own list: the enemy's hurt goes through
  // the same modifiers as any other. Nobody is brought to the field here; the fallen are told of at
  // the step's one place for it.
  beforeBuildingDamage({ state, world, modId, mods }, hit) {
    const { building, source } = hit;
    if (building.kind !== 'wall' || source.unitId === undefined) return hit.amount;
    const striker = unitById(state, source.unitId);
    // One that flies bites the wall from above the stakes.
    if (striker && striker.side === 'enemy' && striker.hp > 0 && world.content.units[striker.kind].behaviour !== 'flyer') {
      damageUnit(state, world, striker.id, STAKES.damage[building.level - 1], STAKES.damageType, { modId, via: 'effect' }, mods);
    }
    return hit.amount;
  },
};
