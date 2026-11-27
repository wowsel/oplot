import type { BuildingDef, BuildingKind } from '../sim/defs';
import { ARSENAL, BAKERY, CITADEL, COURT, DEEPMINE, QUARRY } from './variant-mods';

/**
 * Prices and incomes (plan 13). The castle alone gives little: the farms are what a battle is paid
 * with. A farm's first and second levels pay for themselves in about two nights, the third in about
 * three (the upgrades were made a quarter cheaper, and the castle's first upgrade 18 → 13, after the
 * owner's third game; the castle's upgrades 13 and 36 → 8 and 22 on 2026-10-08). Each level costs more than the one before; the castle's levels are the
 * dearest things there are. A farm that falls at night pays nothing that morning and stands again
 * with the others: the loss is one night's income, never a ruin to be raised.
 */
export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  castle: {
    kind: 'castle',
    // Two fifths cheaper than the 13 and 36 they were (the owner, 2026-10-08: «срезать процентов на 40 апгрейд самого замка»).
    costs: [0, 8, 22],
    hp: [550, 750, 950],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'citadel', mod: CITADEL }, { id: 'court', mod: COURT }, { id: 'arsenal', mod: ARSENAL, locked: true }],
  },
  mill: {
    kind: 'mill',
    costs: [6, 9, 12],
    hp: [150, 225, 330],
    economic: true,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [
      { id: 'windmill', income: { type: 'flat', perLevel: [3, 7, 11] } },
      // Its upgrades are cheaper than the mill's since the owner's first recorded game: a raised granary adds
      // next to nothing on its first morning, and at the mill's 9 and 12 raising it on day 6 was hardly worth it.
      { id: 'granary', costs: [6, 6, 9], income: { type: 'growth', start: 1, capPerLevel: [4, 9, 14] } },
      // As the windmill at the first level, one gold a morning less at the second and the third, for sturdier soldiers.
      { id: 'bakery', income: { type: 'flat', perLevel: [3, 6, 10] }, mod: BAKERY, locked: true },
    ],
  },
  mine: {
    kind: 'mine',
    costs: [8, 10, 18],
    hp: [200, 300, 440],
    economic: true,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [
      { id: 'goldmine', income: { type: 'flat', perLevel: [4, 9, 15] } },
      { id: 'quarry', income: { type: 'flat', perLevel: [3, 7, 12] }, mod: QUARRY },
      // 3, 4, then 5 a morning at the first level; grown, it pays 5 / 10 / 16 — one more than the
      // gold mine. It draws a pack of hounds every night, and one that falls counts from 3 again.
      { id: 'deepmine', income: { type: 'growth', start: 3, capPerLevel: [5, 5, 5], bonusPerLevel: [0, 5, 11] }, mod: DEEPMINE, locked: true },
    ],
  },
  archers: {
    kind: 'archers',
    costs: [5, 9, 14],
    hp: [250, 375, 550],
    economic: false,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [
      { id: 'bowmen', squad: { unit: 'bowman', size: 4 } },
      { id: 'crossbowmen', squad: { unit: 'crossbowman', size: 3 } },
      { id: 'infiltrators', squad: { unit: 'infiltrator', size: 2, sizeByLevel: [2, 3, 3] }, locked: true },
    ],
  },
  infantry: {
    kind: 'infantry',
    costs: [5, 9, 14],
    hp: [250, 375, 550],
    economic: false,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [
      { id: 'spearmen', squad: { unit: 'spearman', size: 4 } },
      // A fifth less health at the first level than the unit's own; the second and the third as the unit's own would be.
      { id: 'shieldbearers', squad: { unit: 'shieldbearer', size: 3, hpByLevel: [230, 360, 432] } },
      { id: 'knights', squad: { unit: 'knight', size: 2, sizeByLevel: [2, 2, 3], mode: 'follow' }, locked: true },
      // Under the perk «Орден» (plan 30).
      { id: 'berserkers', squad: { unit: 'berserker', size: 3, sizeByLevel: [3, 3, 4] }, locked: true },
    ],
  },
  tower: {
    kind: 'tower',
    costs: [4, 7, 11],
    hp: [250, 375, 550],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [
      { id: 'arrowtower', attack: { damage: 12, damageType: 'normal', intervalSec: 0.6, range: 5.5, speed: 12, prefer: [{ trait: 'fast' }] } },
      // On a land of the march (plan 33) its plain stone is half of this, and from the second level it
      // throws stones of fire: every enemy covered in tar that a stone hits burns, and the fire runs on
      // through the tarred beside it. The fire is the catapult's damage there — and it goes through armour.
      {
        id: 'catapult',
        attack: {
          damage: 21, damageType: 'normal', intervalSec: 3, range: 6.5, minRange: 2, splash: 1.2, speed: 6, ground: true,
          march: { damage: 10, ignite: { dps: [0, 10, 16], sec: 4, damageType: 'piercing', spread: 0.8 } },
        },
      },
      // It does not shoot: every enemy within three cells of its walls walks slower and burns.
      // On a land of the march (plan 33; the owner: «смоляные башни обливают смолой и засчёт этого
      // замедляют, а камнемёты… поджигать всех облитых») it burns nobody: it covers in tar and slows, more
      // with each level, two and a half cells from its walls; the tar stays two and a half seconds on
      // one who has left. Where a perk opens it on a land with walls it is the tower it was.
      {
        id: 'tartower', locked: true,
        aura: {
          radius: 3, slowMul: 0.6, burnDps: [8, 13, 20], damageType: 'normal', lingerSec: 1,
          march: { radius: 2.5, slowMul: [0.6, 0.55, 0.5], burnDps: [0, 0, 0], tarSec: 2.5 },
        },
      },
      // The houses of an order (plan 27): under the perk «Орден» they are what a tower spot takes, and the
      // three above are locked out. They do not shoot: each keeps a squad, at a barracks' price.
      { id: 'mages', costs: [5, 9, 14], squad: { unit: 'mage', size: 2, sizeByLevel: [2, 2, 3] }, locked: true },
      { id: 'clerics', costs: [5, 9, 14], squad: { unit: 'cleric', size: 2, sizeByLevel: [2, 2, 3] }, locked: true },
    ],
  },
  wall: {
    kind: 'wall',
    costs: [2, 4, 6],
    hp: [300, 600, 1000],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'wall' }],
  },
};
