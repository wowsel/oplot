/** «Хозяйство». Opens the third variants of the farms: the bakery and the deep mine. Flags only. */
import type { ModDef } from '../../sim/mods/types';

export const FARMING: ModDef = {
  id: 'farming',
  kind: 'perk',
  group: 'economy',
  flags: ['unlock.bakery', 'unlock.deepmine'],
};
