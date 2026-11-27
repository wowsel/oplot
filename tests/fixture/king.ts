import type { KingDef } from '../../src/sim/defs';

/** Starting values; tuned later by the balance runner. */
export const KING: KingDef = {
  unit: 'king',
  // «Натиск».
  ability: {
    kind: 'dash',
    distance: 4,
    durationSec: 0.25,
    damage: 30,
    damageType: 'normal',
    width: 0.9,
    knockback: 1.5,
    knockbackSec: 0.3,
    cooldownSec: 8,
  },
  respawnSec: 10,
};
