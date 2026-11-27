import type { EconomyDef } from '../sim/defs';

export const ECONOMY: EconomyDef = {
  // One more than the 16 it was (the owner, 2026-10-08: «стартовое золото нужно увеличить на 1»).
  startGold: 17,
  castleIncome: [5, 7, 10],
  nights: 10,
  nightScoreBase: 500,
  nightScoreCastle: 500,
  nightScoreKingFall: 100,
  nightScoreBuildingLost: 50,
  // The perks are held by their groups: one of a group at most. Only the mutations are counted.
  loadoutLimits: { mutations: 3 },
  // The first battle's perks, one of a group (design 11.4): «Знамя», «Каменщики», «Ссуда», «Несокрушимый».
  // The order is that of the perks' record.
  defaultLoadout: { perks: ['banner', 'unbreakable', 'loan', 'masons'], mutations: [] },
};
