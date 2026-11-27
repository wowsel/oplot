/** «Хрупкий король». A king who falls is away until the morning. A flag only. Not for a land where he cannot fall. */
import type { ModDef } from '../../sim/mods/types';

export const FRAGILE_KING: ModDef = {
  id: 'fragileKing',
  kind: 'mutation',
  scorePct: 20,
  notOnMarch: true,
  flags: ['kingStaysFallen'],
};
