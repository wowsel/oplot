import type { UnitDef } from '../sim/defs';

/** Starting values; tuned later by the balance runner. Speeds and ranges are in cells. */
export const UNITS: Record<string, UnitDef> = {
  king: {
    id: 'king', side: 'ally',
    hp: 100, armor: 'light', speed: 3.0, radius: 0.35,
    // A strong fighter, not an army: his swing takes the three nearest.
    attack: { damage: 10, damageType: 'normal', intervalSec: 0.7, range: 1.5, arcDeg: 120, maxTargets: 3 },
  },
  bowman: {
    id: 'bowman', side: 'ally',
    hp: 54, armor: 'light', speed: 1.75, radius: 0.28,
    // After what flies they shoot the fast: the hounds, which go for the farms as the bats do.
    attack: { damage: 5, damageType: 'normal', intervalSec: 0.9, range: 5, projectileSpeed: 12, prefer: [{ trait: 'fast' }] },
  },
  crossbowman: {
    id: 'crossbowman', side: 'ally',
    hp: 63, armor: 'light', speed: 1.6, radius: 0.28,
    attack: { damage: 14, damageType: 'piercing', intervalSec: 2.2, range: 4.5, projectileSpeed: 14 },
  },
  // Two who do not shoot: once in eight seconds each leaps at the enemy with the most health within six
  // cells of the squad's post and of itself, stabs it hard and leaves a poison. The answer to a chief,
  // to a ram and to the armoured; against a crowd they are slow — a leap kills one, and the leaps are
  // few. (Twenty every three seconds with six seconds of poison at first: with that they cleared a
  // crowd as fast as the bowmen and a chief no faster than the crossbowmen, and the owner built
  // nothing else. Measured by `RUN=archers npm run balance`.) The poison outlasts the leap, so that
  // the next leap goes to one not yet poisoned.
  infiltrator: {
    id: 'infiltrator', side: 'ally', base: 'bowman',
    hp: 54, armor: 'light', speed: 1.75, radius: 0.28,
    attack: { damage: 95, damageType: 'piercing', intervalSec: 8, range: 6, leap: { poison: { dps: 5, sec: 12, damageType: 'piercing' } } },
  },
  // The two of an order (plan 27), on the tower spots under the perk «Орден». A mage has two attacks, by
  // the owner's word: with four enemies or more within his range he casts a chain lightning — from the
  // nearest to the nearest of the last, five in all; with three or fewer, a fireball at the one with the
  // most health, and nobody beside it is hurt. Every third cast of either kind turns an enemy in light
  // armour into a sheep for four seconds: it does not strike and walks at half its speed.
  // The fireball is 50 (60 at first: by the rows the order with mages alone was then a plain step up from
  // the towers; the chain is left as it was — a cut of it takes from the mages alone and nothing from
  // the mixed order, whose mages stand in the yard and throw fireballs).
  // (Before: one bolt of 26 over a radius of 1.4 — strong against a crowd, lost against armour, rams
  // and the chief.)
  mage: {
    id: 'mage', side: 'ally', base: 'bowman',
    hp: 54, armor: 'light', speed: 1.75, radius: 0.28,
    attack: {
      damage: 50, damageType: 'normal', intervalSec: 2.4, range: 5, projectileSpeed: 10, look: 'fireball', aim: 'most-health',
      chain: { atLeast: 4, damage: 22, jump: 2.5, targets: 5 },
      sheep: { every: 3, sec: 4, speedMul: 0.5 },
    },
  },
  // He does not fight: once in a second and a half he gives `damage` health to the most hurt of the
  // player's people within four cells — a soldier or the king, his own kind last. (6 at first, by the
  // architect's caution; at 6 a house of clerics was worth less than a house of mages in every row.)
  cleric: {
    id: 'cleric', side: 'ally', base: 'bowman',
    hp: 54, armor: 'light', speed: 1.75, radius: 0.28,
    attack: { damage: 10, damageType: 'normal', intervalSec: 1.5, range: 4, heal: { range: 4 }, bless: { range: 6 } },
  },
  // The holding (plan 32, on a land that has `pinning`): a blade at his post holds two enemies, a
  // shieldbearer four. With one and two a squad under a tower stopped too few of a pack to be worth its gold.
  spearman: {
    id: 'spearman', side: 'ally', pins: 2,
    hp: 126, armor: 'light', speed: 1.75, radius: 0.28,
    // The spear is what stops a hound: its blow slows the one struck and turns a hound on the spearman,
    // and the spearman dashes at an enemy not yet in his reach, a fast one before any other.
    attack: {
      damage: 8, damageType: 'normal', intervalSec: 1.0, range: 1.3, bonus: { trait: 'fast', mul: 1.5 },
      hold: { slowMul: 0.7, sec: 1.5, against: { trait: 'fast', slowMul: 0.4 }, draws: true },
      prefer: [{ trait: 'fast' }],
      charge: { range: 4, speed: 5, stunSec: 0.6, cooldownSec: 6 },
    },
  },
  shieldbearer: {
    id: 'shieldbearer', side: 'ally', taunt: 3.5, pins: 4,
    hp: 288, armor: 'heavy', speed: 1.5, radius: 0.3,
    attack: { damage: 5, damageType: 'normal', intervalSec: 1.2, range: 1.0 },
  },
  // Few, armoured, as fast as the king: they begin by following him.
  knight: {
    id: 'knight', side: 'ally', base: 'shieldbearer', pins: 2,
    hp: 200, armor: 'heavy', speed: 3.0, radius: 0.3,
    attack: { damage: 12, damageType: 'normal', intervalSec: 1.0, range: 1.2 },
  },
  // The order's own infantry (plan 30, the owner: «безрассудные берсерки с двумя топорами»): light
  // armour, no taunt, no hold. While he strikes, each blow shortens the wait for the next by 6% of the
  // interval, to 48% at eight; a second without a blow takes one stage off. The raider he hurts turns
  // on him, whoever taunts beside: he is the one who is struck, and so the one the clerics are for.
  // (150 health and 11 at first: by the rows a plain step up from the shieldbearers, clerics or no clerics.)
  berserker: {
    id: 'berserker', side: 'ally', base: 'spearman', pins: 2,
    hp: 90, armor: 'light', speed: 2.0, radius: 0.28,
    attack: {
      damage: 10, damageType: 'normal', intervalSec: 0.9, range: 1.1,
      frenzy: { stepPct: 6, max: 8, decaySec: 1 },
      draws: { behaviours: ['raider'], leash: 4, overTaunt: true },
    },
  },
  // The four below are about a twentieth stronger since the owner's fifth game (54/5, 32/5, 200/12, 280/28 before).
  // The holding: one who walks is held from a cell and a half — he steps off the road to the blade
  // that stops him and no further; a hound only by a blade it has all but run into. A ram and a brute
  // take two hands, a chief three.
  marauder: {
    id: 'marauder', side: 'enemy', behaviour: 'raider', pinReach: 1.5,
    // His reach is short: only the front rank of a pack gets its blows in.
    hp: 56, armor: 'light', speed: 1.35, radius: 0.3,
    attack: { damage: 5.25, damageType: 'normal', intervalSec: 1.0, range: 0.7 },
  },
  hound: {
    id: 'hound', side: 'enemy', behaviour: 'hound', traits: ['fast'], pinReach: 0.5, pinOnlyBy: ['spearman'],
    hp: 34, armor: 'light', speed: 2.5, radius: 0.25,
    attack: { damage: 5.25, damageType: 'normal', intervalSec: 0.8, range: 0.8 },
  },
  armored: {
    id: 'armored', side: 'enemy', behaviour: 'raider', pinReach: 1.5,
    hp: 210, armor: 'heavy', speed: 0.95, radius: 0.35,
    attack: { damage: 12.5, damageType: 'normal', intervalSec: 1.4, range: 1.0 },
  },
  ram: {
    id: 'ram', side: 'enemy', behaviour: 'ram', traits: ['siege'], pinCost: 2, pinReach: 1.5,
    hp: 295, armor: 'heavy', speed: 0.75, radius: 0.45,
    attack: { damage: 29.5, damageType: 'siege', intervalSec: 2.5, range: 1.2 },
  },
  // The one that flies (plan 29). It comes along its gate's road in the air, over everybody: no blade, no
  // stone and no tar reaches it — arrows, bolts and a mage's charge do. It bites the mills and the mines by
  // the road, a wall of the second or third level that stops it (a wall of the first it flies over), and
  // the castle; never people. It bites for twenty seconds in all and is gone, killed or not: 3 a second
  // off a building from each (normal damage, halved by stone and timber), sixty at the most. A pack nobody
  // shoots must eat the mine it goes for with a third to spare (4 a bite at first: five ate a mine of the
  // first level exactly, too tight both ways); an arrow tower or a squad of bowmen by the mine saves it.
  bat: {
    id: 'bat', side: 'enemy', behaviour: 'flyer',
    hp: 26, armor: 'light', speed: 2.6, radius: 0.2,
    attack: { damage: 6, damageType: 'normal', intervalSec: 1.0, range: 0.3 },
    raid: { biteSec: 20, maxSec: 75, overWalls: 1 },
  },
  // A lesser boss, for the middle of a battle: three tenths of the chief in health, half of his blow,
  // a little faster. An event for an army of the first and second level, not a breaker of walls.
  // (600 and 21 at first: with them the fifth night took half the castle from the sensible bot.)
  brute: {
    id: 'brute', side: 'enemy', behaviour: 'raider', base: 'chief', pinCost: 2, pinReach: 1.5,
    hp: 450, armor: 'heavy', speed: 1.0, radius: 0.4,
    attack: { damage: 18, damageType: 'normal', intervalSec: 1.8, range: 1.4, area: 1.2 },
  },
  // Cut by fifteen in a hundred after the owner's fifth game (1800 and 40 before): «сносят всё на своём пути».
  chief: {
    id: 'chief', side: 'enemy', behaviour: 'raider', pinCost: 3,
    hp: 1530, armor: 'heavy', speed: 0.85, radius: 0.45,
    attack: { damage: 34, damageType: 'normal', intervalSec: 1.8, range: 1.6, area: 1.5 },
  },
};
