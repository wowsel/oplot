/**
 * «Ссуда». Ten gold more to begin with, and for the first five mornings the castle pays two gold
 * less: the first days are bought at the cost of the next ones.
 */
import { takeGold } from '../../sim/mods/actions';
import type { ModDef } from '../../sim/mods/types';

export const LOAN = { startGold: 10, mornings: 5, less: 2 } as const;

export const LOAN_PERK: ModDef = {
  id: 'loan',
  kind: 'perk',
  group: 'economy',
  stats: [{ stat: 'startGold', op: 'add', value: LOAN.startGold }],
  // The day is still the night just lived through: the first morning is the morning of day 1.
  onMorning(ctx) {
    if (ctx.state.day <= LOAN.mornings) takeGold(ctx, LOAN.less);
  },
};
