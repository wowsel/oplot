import { gateOfSpot } from '../sim/lanes';
import type { ModDef } from '../sim/mods/types';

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
        { damage: 8, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12, prefer: [{ trait: 'fast' }] },
        { damage: 12, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12, targets: 2, prefer: [{ trait: 'fast' }] },
      ],
    },
  ],
};

export const COURT: ModDef = {
  id: 'variant.court',
  stats: [
    { stat: 'building.income', op: 'add', value: [0, 4, 6], only: { owner: true } },
    // The king is back sooner.
    { stat: 'king.respawnSec', op: 'atMost', value: 5 },
  ],
};

export const QUARRY: ModDef = {
  id: 'variant.quarry',
  // A floor rather than an addition: two quarries give the larger discount, not the sum.
  stats: [{ stat: 'stoneDiscountPct', op: 'atLeast', value: [25, 35, 50] }],
};

/** The soldiers of every barracks: those a bakery feeds. The king is not among them. */
export const SQUAD_UNITS = ['bowman', 'crossbowman', 'infiltrator', 'spearman', 'shieldbearer', 'knight', 'mage', 'cleric', 'berserker'] as const;

/** How much more health a soldier has for each bakery that stands. */
export const BAKERY_HP_MUL = 1.15;

export const BAKERY: ModDef = {
  id: 'variant.bakery',
  // One rule a bakery: two bakeries multiply. The level does not matter.
  stats: [{ stat: 'unit.maxHp', op: 'mul', value: BAKERY_HP_MUL, only: { units: SQUAD_UNITS } }],
};

/** The hounds a deep mine draws on the night of this day: three on the first three nights, one more every three nights. */
export const deepminePack = (day: number): number => 3 + Math.floor((day - 1) / 3);

export const DEEPMINE: ModDef = {
  id: 'variant.deepmine',
  // A pack of hounds every night, through the mine's own gate and with the night's second surge. A
  // gate that is still shut lets no pack through. The schedule given is left as it is.
  transformSchedule({ state, world, owner }, schedule) {
    if (!owner || schedule.length === 0) return schedule;
    const gateId = gateOfSpot(world, owner.spotId);
    const gate = world.land.gates.find((g) => g.id === gateId);
    if (!gate || gate.firstNight > state.day) return schedule;
    const times = [...new Set(schedule.map((w) => w.atSec))].sort((a, b) => a - b);
    const atSec = times[1] ?? times[0];
    return [...schedule, { atSec, gateId, units: [{ enemy: 'hound', count: deepminePack(state.day) }], bound: true }];
  },
};

export const ARSENAL: ModDef = {
  id: 'variant.arsenal',
  // By the castle's level; the castle picks its variant at level 2, so the first entry is never used.
  // The towers' shots and the tar tower's burning both go through `building.damage`.
  stats: [
    { stat: 'building.damage', op: 'mul', value: [1, 1.35, 1.6], only: { kinds: ['tower'] } },
    { stat: 'unit.damage', op: 'mul', value: [1, 1.4, 1.7], only: { units: ['king'] } },
  ],
};
