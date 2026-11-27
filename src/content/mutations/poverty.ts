/**
 * «Нищета». Half the castle's income, rounded: 5, 7, 10 become 3, 4, 5, and what the court adds is
 * halved with it. The farms pay as ever, and the gold a battle begins with is as ever.
 *
 * It used to halve the starting gold too. The rows could not price that: a bot's first days are a
 * fixed order, and two gold short of it the order no longer buys its first tower — a cliff, not a
 * curve (the recorded build wins 100% with all of its 26 gold, 4% with 23, whatever the income).
 * A person changes the order. The score is by the rows with the bats in the game: the recorded build
 * wins 75.5% under it and loses 2.5 free nights, the sensible bot wins a third of its battles — the
 * formula gives the most, +50, for both. (Before the bats the recorded build lost no battle to it and
 * the score stood at +30, between the two.)
 */
import type { ModDef } from '../../sim/mods/types';

export const POVERTY = { mul: 0.5 } as const;

export const POVERTY_MUTATION: ModDef = {
  id: 'poverty',
  kind: 'mutation',
  scorePct: 50,
  stats: [
    { stat: 'building.income', op: 'mul', value: POVERTY.mul, only: { kinds: ['castle'] } },
  ],
};
