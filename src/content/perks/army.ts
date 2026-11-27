/** «Армия». Opens the third variants of the barracks: the infiltrators and the knights. Flags only. */
import type { ModDef } from '../../sim/mods/types';

export const ARMY: ModDef = {
  id: 'army',
  kind: 'perk',
  group: 'army',
  flags: ['unlock.infiltrators', 'unlock.knights'],
};
