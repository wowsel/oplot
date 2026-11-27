import type { KingDef } from '../sim/defs';

/** Starting values; tuned later by the balance runner. */
export const KING: KingDef = {
  unit: 'king',
  // «Натиск».
  ability: {
    kind: 'dash',
    distance: 4,
    durationSec: 0.25,
    // The rush breaks him out of a ring: it throws back more than it hurts. It grows with the castle,
    // and at level 1 takes less than half of a marauder.
    damage: 20,
    damageByLevel: [20, 28, 36],
    damageType: 'normal',
    width: 0.9,
    maxTargets: 4,
    knockback: 1.5,
    knockbackSec: 0.3,
    cooldownSec: 10,
  },
  // A fall costs: a quarter of a minute, and five seconds more for each fall of the same night.
  respawnSec: 15,
  respawnGrowSec: 5,
  respawnMaxSec: 30,
};
