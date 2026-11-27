/**
 * The perks, one file each, in the order of the design's table: the order of this record is the order
 * a loadout is put in. Plan 14 brings the three that test the mechanism; plan 15 the rest.
 */
import type { ModDef } from '../../sim/mods/types';
import { ARMY } from './army';
import { BANNER_PERK } from './banner';
import { FARMING } from './farming';
import { FORTIFICATIONS } from './fortifications';
import { LAST_STAND } from './lastStand';
import { LOAN_PERK } from './loan';
import { MASONS_PERK } from './masons';
import { ORDER } from './order';
import { RESERVE } from './reserve';
import { ROYAL_BOW } from './royalBow';
import { STAKES_PERK } from './stakes';
import { TROPHIES_PERK } from './trophies';
import { UNBREAKABLE_PERK } from './unbreakable';
import { WHIRLWIND_PERK } from './whirlwind';

/**
 * «Страховка» (./insurance) is written and tested but held back from the game: measured, it changes
 * no purchase of the bots and gives the family rows +39 points — a passive perk, by the yardstick of
 * design 11.3. It comes back by one line here.
 */
export const PERKS: Record<string, ModDef> = {
  [FARMING.id]: FARMING,
  [ARMY.id]: ARMY,
  [FORTIFICATIONS.id]: FORTIFICATIONS,
  [ROYAL_BOW.id]: ROYAL_BOW,
  [BANNER_PERK.id]: BANNER_PERK,
  [UNBREAKABLE_PERK.id]: UNBREAKABLE_PERK,
  [WHIRLWIND_PERK.id]: WHIRLWIND_PERK,
  [LOAN_PERK.id]: LOAN_PERK,
  [TROPHIES_PERK.id]: TROPHIES_PERK,
  [RESERVE.id]: RESERVE,
  [MASONS_PERK.id]: MASONS_PERK,
  [STAKES_PERK.id]: STAKES_PERK,
  [ORDER.id]: ORDER,
  [LAST_STAND.id]: LAST_STAND,
};
