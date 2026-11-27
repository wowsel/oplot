/**
 * What the scene needs to know of the perks to show them at work: the numbers are the perks' own,
 * read from their files, never copied here.
 */
import { BANNER } from '../content/perks/banner';
import { MASONS } from '../content/perks/masons';
import { RESERVE_SEC } from '../content/perks/reserve';
import { TROPHIES } from '../content/perks/trophies';
import { TICKS_PER_SECOND, type GameState } from '../sim';

export const has = (state: GameState, perk: string): boolean => state.loadout.perks.includes(perk);

/** How far round the king «Знамя» reaches, in cells; null without the perk. */
export const bannerReach = (state: GameState): number | null => (has(state, 'banner') ? BANNER.radius : null);

/** Is this wall being mended by «Каменщики» now: left alone long enough, and not yet whole. */
export function mending(state: GameState, spotId: string, hp: number, full: number): boolean {
  if (!has(state, 'masons') || hp >= full || hp <= 0) return false;
  const struck = (state.modState.masons as { struck?: Record<string, number> } | undefined)?.struck?.[spotId];
  return struck !== undefined && state.tick - struck >= MASONS.quietSec * TICKS_PER_SECOND;
}

/** The soldiers of a barracks on their way back with «Резерв»: for each, the share of the wait that has passed. */
export function returning(state: GameState, spotId: string): number[] {
  const out: number[] = [];
  for (const t of state.timers) {
    if (t.modId !== 'reserve') continue;
    const data = t.data as { spotId?: string } | null;
    if (data?.spotId === spotId) out.push(1 - t.ticksLeft / (RESERVE_SEC * TICKS_PER_SECOND));
  }
  return out;
}

/** The gold «Трофеи» has earned for the coming morning so far; null without the perk. */
export function trophiesEarned(state: GameState): number | null {
  if (!has(state, 'trophies')) return null;
  const kills = (state.modState.trophies as { kills?: number } | undefined)?.kills ?? 0;
  return Math.min(TROPHIES.maxPerMorning, Math.floor(kills / TROPHIES.killsPerGold));
}

/** Which of the three pictures a stage of the frenzy wears: 0 none, 1–3 the first, 4–6 the second, 7 and up the third. */
export const frenzyLook = (stage: number): 0 | 1 | 2 | 3 => (stage <= 0 ? 0 : stage <= 3 ? 1 : stage <= 6 ? 2 : 3);
