/**
 * «Вихрь». The wait for the king's ability is two fifths shorter, and every enemy the ability kills
 * takes another second off it — never below one second.
 */
import { shortenAbility, triggered } from '../../sim/mods/actions';
import type { ModDef } from '../../sim/mods/types';
import { KING_ID } from '../../sim/state';

export const WHIRLWIND = { cooldownMul: 0.6, perKillSec: 1, floorSec: 1 } as const;

export const WHIRLWIND_PERK: ModDef = {
  id: 'whirlwind',
  kind: 'perk',
  group: 'king',
  stats: [{ stat: 'king.abilityCooldownSec', op: 'mul', value: WHIRLWIND.cooldownMul }],
  // Only what the ability itself killed: not his blade, not a soldier, not a tower.
  onUnitDied(ctx, unit, source) {
    if (unit.side !== 'enemy' || source.unitId !== KING_ID || source.via !== 'ability') return;
    shortenAbility(ctx, WHIRLWIND.perKillSec, WHIRLWIND.floorSec);
    triggered(ctx, { x: unit.x, y: unit.y });
  },
};
