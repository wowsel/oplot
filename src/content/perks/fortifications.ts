/**
 * «Укрепления». Opens the tar tower. Flags only. The arsenal stays in the content, locked, and no perk
 * opens it in version 2: measured, it costs the castle the citadel's health and shots and loses for it.
 */
import type { ModDef } from '../../sim/mods/types';

/** The blades that hold a post in the road (plan 32): those the land's holding gives hands to. */
const BLADES = ['spearman', 'shieldbearer', 'knight', 'berserker'] as const;

// A sixth more (50 seeds, the serpentine, towers by their places with infantry under them): 80% of the castle
// left after the last night for 70; on the hard level 6.5 free nights for 5.8; on «Кошмар» 92% of battles won
// for 70%. (With three tenths more: 90% of the castle and 98% on «Кошмар» — the level gone.)
export const FORTIFICATIONS_MARCH = { hpMul: 1.15 } as const;

/**
 * On a land of the march the tar tower is the land's own. There the perk digs the infantry in: the
 * blades that hold the road under the towers have more health. (Not "more tar": the owner's game —
 * «смоляные башни какая-то имба».)
 */
export const fortificationsMarch = (hpMul: number): ModDef => ({
  id: 'fortifications',
  kind: 'perk',
  group: 'fort',
  flags: ['unlock.tartower'],
  stats: [{ stat: 'unit.maxHp', op: 'mul', value: hpMul, only: { side: 'ally', units: BLADES } }],
});

export const FORTIFICATIONS: ModDef = {
  id: 'fortifications',
  kind: 'perk',
  group: 'fort',
  flags: ['unlock.tartower'],
  march: fortificationsMarch(FORTIFICATIONS_MARCH.hpMul),
};
