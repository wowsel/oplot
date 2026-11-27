/**
 * «Страховка». Mills and mines have three tenths more health; one that fell in the night still pays
 * half in the morning, and a growing income does not start over.
 */
import type { ModDef } from '../../sim/mods/types';

export const INSURANCE = { hpMul: 1.3, fallenIncomePct: 50 } as const;

export const INSURANCE_PERK: ModDef = {
  id: 'insurance',
  kind: 'perk',
  group: 'economy',
  flags: ['keepGrowthWhenFallen'],
  stats: [
    { stat: 'building.maxHp', op: 'mul', value: INSURANCE.hpMul, only: { kinds: ['mill', 'mine'] } },
    { stat: 'building.fallenIncomePct', op: 'add', value: INSURANCE.fallenIncomePct, only: { kinds: ['mill', 'mine'] } },
  ],
};
