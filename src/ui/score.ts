/**
 * What a night's score was made of, for the result and the morning. Under mutations the score is the
 * night's points times a multiplier, so what a night lost is not «held − score»: it is the sum of its
 * penalties, and the multiplier is told beside it. Plain arithmetic; no markup.
 */
import { UI } from './strings';
export interface NightParts { score: number; held: number; kingFalls: number; fallPenalty: number; buildingsLost: number; buildingPenalty: number }

/** The points a night lost to the king's falls and to buildings: its penalties, before any multiplier. */
export const nightLoss = (p: NightParts): number => p.fallPenalty + p.buildingPenalty;

/** Over a battle: what the castle earned by standing, and what the penalties took, both before the multiplier. */
export function battleParts(parts: readonly NightParts[]): { held: number; penalties: number } {
  return { held: parts.reduce((a, p) => a + p.held, 0), penalties: parts.reduce((a, p) => a + nightLoss(p), 0) };
}

/** A multiplier as the player reads it: «×1,6». */
export const timesOf = (pct: number): string => `×${UI.decimal(String(Math.round(100 + pct) / 100))}`;
