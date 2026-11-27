import type { EconomyDef } from '../../src/sim/defs';

export const ECONOMY: EconomyDef = {
  startGold: 12,
  castleIncome: [3, 5, 8],
  nights: 10,
  nightScoreBase: 500,
  nightScoreCastle: 500,
  nightScoreKingFall: 100,
  nightScoreBuildingLost: 50,
};
