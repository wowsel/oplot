import type { UnitDef } from '../../src/sim/defs';

/** Starting values; tuned later by the balance runner. Speeds and ranges are in cells. */
export const UNITS: Record<string, UnitDef> = {
  king: {
    id: 'king', side: 'ally',
    hp: 200, armor: 'light', speed: 3.4, radius: 0.35,
    attack: { damage: 14, damageType: 'normal', intervalSec: 0.7, range: 1.5, arcDeg: 120 },
  },
  bowman: {
    id: 'bowman', side: 'ally',
    hp: 30, armor: 'light', speed: 2.1, radius: 0.28,
    attack: { damage: 6, damageType: 'normal', intervalSec: 0.9, range: 5, projectileSpeed: 12 },
  },
  crossbowman: {
    id: 'crossbowman', side: 'ally',
    hp: 35, armor: 'light', speed: 1.9, radius: 0.28,
    attack: { damage: 14, damageType: 'piercing', intervalSec: 2.2, range: 4.5, projectileSpeed: 14 },
  },
  spearman: {
    id: 'spearman', side: 'ally',
    hp: 70, armor: 'light', speed: 2.1, radius: 0.28,
    attack: { damage: 8, damageType: 'normal', intervalSec: 1.0, range: 1.3, bonus: { trait: 'fast', mul: 1.5 } },
  },
  shieldbearer: {
    id: 'shieldbearer', side: 'ally', taunt: 2.5,
    hp: 160, armor: 'heavy', speed: 1.8, radius: 0.3,
    attack: { damage: 5, damageType: 'normal', intervalSec: 1.2, range: 1.0 },
  },
  marauder: {
    id: 'marauder', side: 'enemy', behaviour: 'raider',
    hp: 30, armor: 'light', speed: 1.6, radius: 0.3,
    attack: { damage: 5, damageType: 'normal', intervalSec: 1.0, range: 1.0 },
  },
  hound: {
    id: 'hound', side: 'enemy', behaviour: 'hound', traits: ['fast'],
    hp: 18, armor: 'light', speed: 2.9, radius: 0.25,
    attack: { damage: 4, damageType: 'normal', intervalSec: 0.6, range: 0.8 },
  },
  armored: {
    id: 'armored', side: 'enemy', behaviour: 'raider',
    hp: 110, armor: 'heavy', speed: 1.1, radius: 0.35,
    attack: { damage: 12, damageType: 'normal', intervalSec: 1.4, range: 1.0 },
  },
  ram: {
    id: 'ram', side: 'enemy', behaviour: 'ram', traits: ['siege'],
    hp: 220, armor: 'heavy', speed: 0.9, radius: 0.45,
    attack: { damage: 60, damageType: 'siege', intervalSec: 2.5, range: 1.2 },
  },
  chief: {
    id: 'chief', side: 'enemy', behaviour: 'raider',
    hp: 1500, armor: 'heavy', speed: 1.0, radius: 0.45,
    attack: { damage: 40, damageType: 'normal', intervalSec: 1.8, range: 1.6, area: 1.5 },
  },
};
