/**
 * «Орден». No towers: the three variants of a tower are locked out, and a tower spot takes a house of
 * the order instead — of mages or of clerics, each with a squad; and the infantry barracks may keep the
 * order's berserkers. Flags only.
 */
import type { ModDef } from '../../sim/mods/types';

export const ORDER: ModDef = {
  id: 'order',
  kind: 'perk',
  group: 'fort',
  flags: ['unlock.mages', 'unlock.clerics', 'unlock.berserkers', 'lock.arrowtower', 'lock.catapult', 'lock.tartower'],
};
