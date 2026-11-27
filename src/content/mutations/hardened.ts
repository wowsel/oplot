/** «Закалённые». The enemies have 40% more health; the chief and the brute have their own. */
import type { ModDef } from '../../sim/mods/types';
import { RANK_AND_FILE } from './enemies';

export const HARDENED = { hpMul: 1.4 } as const;

export const HARDENED_MUTATION: ModDef = {
  id: 'hardened',
  kind: 'mutation',
  scorePct: 50,
  stats: [{ stat: 'unit.maxHp', op: 'mul', value: HARDENED.hpMul, only: { side: 'enemy', units: RANK_AND_FILE } }],
};
