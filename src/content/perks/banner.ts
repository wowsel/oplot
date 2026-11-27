/**
 * «Знамя». The soldiers of the barracks within four cells of the king strike a quarter harder. While
 * the king is fallen there is no banner.
 */
import { dist } from '../../sim/geometry';
import { kingOf } from '../../sim/king';
import type { ModDef } from '../../sim/mods/types';

export const BANNER = { radius: 4, mul: 1.25 } as const;

export const BANNER_PERK: ModDef = {
  id: 'banner',
  kind: 'perk',
  group: 'army',
  // Called for every blow: who strikes first, then whether the king is on the field, the distance last.
  // A shooter's arrow carries the damage of the moment it was loosed.
  liveDamage({ state, world }, attacker, _target, damage) {
    if (attacker.soldier === null || !world.spots.has(attacker.soldier.squad)) return damage;
    const king = state.king.onField ? kingOf(state) : undefined;
    if (!king || king.hp <= 0 || dist(attacker, king) > BANNER.radius) return damage;
    return damage * BANNER.mul;
  },
};
