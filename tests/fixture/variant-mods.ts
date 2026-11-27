import type { ModDef } from '../../src/sim/mods/types';

/** What building variants change besides their own income. Each is in force while its building stands. */

export const CITADEL: ModDef = {
  id: 'variant.citadel',
  stats: [{ stat: 'building.maxHp', op: 'mul', value: 1.3, only: { owner: true } }],
  // The castle picks its variant at level 2, so the first entry is never used.
  records: [
    {
      slot: 'building.attack',
      only: { owner: true },
      value: [
        null,
        { damage: 12, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12 },
        { damage: 18, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12, targets: 2 },
      ],
    },
  ],
};

export const COURT: ModDef = {
  id: 'variant.court',
  stats: [
    { stat: 'building.income', op: 'add', value: [0, 2, 3], only: { owner: true } },
    // The king is back sooner.
    { stat: 'king.respawnSec', op: 'atMost', value: 5 },
  ],
};

export const QUARRY: ModDef = {
  id: 'variant.quarry',
  // A floor rather than an addition: two quarries give the larger discount, not the sum.
  stats: [{ stat: 'stoneDiscountPct', op: 'atLeast', value: [25, 35, 50] }],
};
