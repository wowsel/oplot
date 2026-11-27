import { UNITS } from '../units';

/** The chief and the brute: one of a night. No mutation makes them more, tougher or faster. */
export const BOSSES: readonly string[] = ['chief', 'brute'];

/** Every enemy a mutation of the enemies touches: all of them but the bosses, the ram among them. */
export const RANK_AND_FILE: readonly string[] = Object.values(UNITS)
  .filter((u) => u.side === 'enemy' && !BOSSES.includes(u.id))
  .map((u) => u.id);
