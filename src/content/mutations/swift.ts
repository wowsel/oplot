/**
 * «Скороходы». The enemies are two fifths faster, the ram among them; the chief and the brute are not.
 * The hounds then outrun the king and the knights: that is the mutation's price. It bites a person who
 * leads the enemies about; the bots stand and fight, and lose next to nothing to it.
 */
import type { ModDef } from '../../sim/mods/types';
import { RANK_AND_FILE } from './enemies';

export const SWIFT = { speedMul: 1.4 } as const;

export const SWIFT_MUTATION: ModDef = {
  id: 'swift',
  kind: 'mutation',
  scorePct: 10,
  stats: [{ stat: 'unit.speed', op: 'mul', value: SWIFT.speedMul, only: { side: 'enemy', units: RANK_AND_FILE } }],
};
