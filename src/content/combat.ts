import type { CombatDef } from '../sim/defs';

export const COMBAT: CombatDef = {
  damageTable: {
    normal: { light: 1.0, heavy: 0.6, structure: 0.5 },
    piercing: { light: 1.0, heavy: 1.3, structure: 0.3 },
    siege: { light: 0.6, heavy: 1.0, structure: 2.0 },
  },
  laneScatter: 0.9,
  spawnGapSec: 0.45,
  packRow: 3,
  packSpread: 0.6,
  packJitter: 0.12,
  peopleSense: 3,
  peopleLeash: 4,
  peoplePathMax: 8,
  buildingReach: 2,
  levelWith: 1,
  houndSense: 5,
  engageAhead: 3,
  wallPathCost: 10,
  stuckSec: 5,
  crowdDepth: 4,
  // Four seconds without a place at a house by the road, and the enemy goes on to the next thing.
  crowdWaitSec: 4,
  // The holding (plan 32): a hand that has let go rests a second; nobody is held longer than eight
  // seconds — about what an aura of tar has of one who walks through it — and one who broke free is
  // nobody's for three. So a wall of shields under one tower delays a pack and does not stop the night.
  pinRestSec: 1,
  pinMaxSec: 8,
  pinFreeSec: 3,
  // One pinned from afar that cannot get to its blade — the places around him are taken — walks on after two seconds.
  pinIdleSec: 2,
  squadLevelMul: [1, 1.25, 1.5],
  soldierSense: 3,
  soldierLeash: 4,
  // On a land of the holding a squad told to hold holds: its blade steps no further than this from the
  // post (the owner, 2026-10-08: «нужен режим "удержания" для войск, иначе они убегают из зоны действия
  // башен за врагами»). 1.5 and 1.0 play alike on the serpentine (50 seeds); 1.5 is an enemy's `pinReach`.
  holdLeash: 1.5,
  preferNearer: 2,
  followGuard: 1.5,
  soldierPathMax: 8,
  squadSpacing: 0.7,
  allyPush: 0.6,
  shotDamageByLevel: [1, 1.5, 2.2],
  maxProjectiles: 60,
  maxNightEnemies: 150,
  maxNightSec: 300,
  earlyCallSec: 2.5,
};
