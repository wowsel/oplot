import type { BuildingDef, BuildingKind } from '../../src/sim/defs';
import { CITADEL, COURT, QUARRY } from './variant-mods';

/** Starting values; tuned later by the balance runner. */
export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  castle: {
    kind: 'castle',
    costs: [0, 10, 16],
    hp: [800, 1300, 1900],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'citadel', mod: CITADEL }, { id: 'court', mod: COURT }],
  },
  mill: {
    kind: 'mill',
    costs: [6, 7, 9],
    hp: [150, 225, 330],
    economic: true,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [
      { id: 'windmill', income: { type: 'flat', perLevel: [2, 4, 6] } },
      { id: 'granary', income: { type: 'growth', start: 0, capPerLevel: [3, 5, 7] } },
    ],
  },
  mine: {
    kind: 'mine',
    costs: [9, 10, 12],
    hp: [200, 300, 440],
    economic: true,
    stone: false,
    ruinsWhenDestroyed: true,
    variants: [
      { id: 'goldmine', income: { type: 'flat', perLevel: [4, 7, 10] } },
      { id: 'quarry', income: { type: 'flat', perLevel: [3, 5, 7] }, mod: QUARRY },
    ],
  },
  archers: {
    kind: 'archers',
    costs: [5, 6, 9],
    hp: [250, 375, 550],
    economic: false,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'bowmen', squad: { unit: 'bowman', size: 4 } }, { id: 'crossbowmen', squad: { unit: 'crossbowman', size: 3 } }],
  },
  infantry: {
    kind: 'infantry',
    costs: [5, 6, 9],
    hp: [250, 375, 550],
    economic: false,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'spearmen', squad: { unit: 'spearman', size: 4 } }, { id: 'shieldbearers', squad: { unit: 'shieldbearer', size: 3 } }],
  },
  tower: {
    kind: 'tower',
    costs: [4, 5, 8],
    hp: [250, 375, 550],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [
      { id: 'arrowtower', attack: { damage: 12, damageType: 'normal', intervalSec: 0.7, range: 5.5, speed: 12 } },
      { id: 'catapult', attack: { damage: 30, damageType: 'normal', intervalSec: 3, range: 6.5, minRange: 2, splash: 1.2, speed: 6 } },
    ],
  },
  wall: {
    kind: 'wall',
    costs: [2, 3, 5],
    hp: [300, 600, 1000],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'wall' }],
  },
};
