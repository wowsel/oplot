/** «Резерв». A fallen soldier of a barracks is back forty seconds later, if the barracks still stands. */
import { reviveSoldier } from '../../sim/mods/actions';
import { addTimer } from '../../sim/mods/timers';
import type { ModDef } from '../../sim/mods/types';
import { ticks } from '../../sim/time';

/** Seconds from the fall to the return. Twenty at first; forty since the measurement of plan 15 (reckless +36 points at twenty, +18 at forty). */
export const RESERVE_SEC = 40;

export const RESERVE: ModDef = {
  id: 'reserve',
  kind: 'perk',
  group: 'army',
  onUnitDied({ state, world, modId }, unit) {
    const m = unit.soldier;
    // A soldier of a barracks: neither the king, nor an enemy, nor one who belongs to no barracks.
    if (m === null || !world.spots.has(m.squad)) return;
    addTimer(state, modId, ticks(RESERVE_SEC), { spotId: m.squad, slot: m.slot });
  },
  // The barracks may have fallen since, and a night that ends first wipes the timer: the morning
  // brings everyone back anyway.
  onTimer(ctx, timer) {
    const { spotId, slot } = timer.data as { spotId: string; slot: number };
    reviveSoldier(ctx, spotId, slot);
  },
};
