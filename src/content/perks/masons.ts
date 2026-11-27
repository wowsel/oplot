/**
 * «Каменщики». Walls and towers have two fifths more health, and a standing wall that nobody has
 * struck for three seconds mends itself: two percent of its full health a second.
 */
import { isStanding } from '../../sim/buildings';
import type { ModDef } from '../../sim/mods/types';
import { maxHp } from '../../sim/rules';
import type { GameState } from '../../sim/state';
import { ticks } from '../../sim/time';

export const MASONS = { hpMul: 1.4, quietSec: 3, mendPctPerSec: 2 } as const;

/**
 * The step of the night on which each wall last lost health, by the id of its spot. Empty by day:
 * the morning wipes it, so a save holds none.
 */
interface Cell { struck: Record<string, number> }

const cellOf = (state: GameState, id: string): Cell => state.modState[id] as unknown as Cell;
const isCount = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// A tenth: a tower at 4, 7 and 10 for 4, 7 and 11, and a cheaper castle. Towers by their places without infantry
// keep 23% of the castle after the last night for 17 (50 seeds); with infantry, the same 70. (15% takes one more
// off the castle's price, and with it arrow towers alone, which win nothing, won every battle.)
export const MASONS_MARCH = { discountPct: 10 } as const;

/** On a land of the march nobody strikes a tower and there are no walls: there the masons build in stone cheaper — the towers and the castle. */
export const masonsMarch = (discountPct: number): ModDef => ({
  id: 'masons',
  kind: 'perk',
  group: 'fort',
  stats: [{ stat: 'stoneDiscountPct', op: 'add', value: discountPct }],
});

export const MASONS_PERK: ModDef = {
  id: 'masons',
  kind: 'perk',
  group: 'fort',
  march: masonsMarch(MASONS_MARCH.discountPct),
  stats: [{ stat: 'building.maxHp', op: 'mul', value: MASONS.hpMul, only: { kinds: ['wall', 'tower'] } }],
  ownState: {
    initial: () => ({ struck: {} }),
    isValid: (raw) => isPlain(raw) && Object.keys(raw).length === 1 && isPlain(raw.struck) && Object.values(raw.struck).every(isCount),
  },
  // The blow is let through as it is; only its step is written down.
  beforeBuildingDamage({ state, modId }, hit) {
    if (hit.building.kind === 'wall' && hit.amount > 0) cellOf(state, modId).struck[hit.building.spotId] = state.tick;
    return hit.amount;
  },
  // A wall nobody struck this night has lost nothing and is not looked at. The full health is asked
  // for only on the step a portion is due.
  onStep({ state, world, modId, mods }) {
    const quiet = ticks(MASONS.quietSec), every = ticks(1);
    const { struck } = cellOf(state, modId);
    for (const spotId in struck) {
      const since = state.tick - struck[spotId];
      if (since < quiet || (since - quiet) % every !== 0) continue;
      const b = state.buildings[spotId];
      // A fallen wall does not rise by night.
      if (!b || !isStanding(b)) continue;
      const full = maxHp(state, world, b, mods);
      if (b.hp < full) b.hp = Math.min(full, b.hp + Math.round((full * MASONS.mendPctPerSec) / 100));
    }
  },
  onMorning({ state, modId }) {
    cellOf(state, modId).struck = {};
  },
};
