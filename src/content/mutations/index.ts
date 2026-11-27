/**
 * The mutations of version 3, one file each: they make the battle harder and the score larger. A
 * loadout takes three at most. They stand after the perks in the game's record of modifiers.
 *
 * What each adds to the score is set with what it costs two bots in view (`RUN=mutations npm run
 * balance`, the first land, the normal level, 200 seeds; docs/balance/mutations.md): the owner's
 * recorded build with its own perks and the sensible bot with the default ones, each by
 * `10 × clamp(round(free nights lost + points of wins lost / 10), 1, 5)`. The score is a decision
 * taken between the two figures, not either of them: the page says which way and why for each.
 */
import type { ModDef } from '../../sim/mods/types';
import { COST_OF_ERROR } from './costOfError';
import { FRAGILE_KING } from './fragileKing';
import { HARDENED_MUTATION } from './hardened';
import { HORDE_MUTATION } from './horde';
import { POVERTY_MUTATION } from './poverty';
import { SWIFT_MUTATION } from './swift';

export const MUTATIONS: Record<string, ModDef> = {
  [HORDE_MUTATION.id]: HORDE_MUTATION,
  [HARDENED_MUTATION.id]: HARDENED_MUTATION,
  [SWIFT_MUTATION.id]: SWIFT_MUTATION,
  [POVERTY_MUTATION.id]: POVERTY_MUTATION,
  [FRAGILE_KING.id]: FRAGILE_KING,
  [COST_OF_ERROR.id]: COST_OF_ERROR,
};
