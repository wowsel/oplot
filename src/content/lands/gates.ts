import { GREENFORD_GATES } from './greenford';
import { SERPENTINE_GATES } from './serpentine';
import { STONEPASS_GATES } from './stonepass';

/** The gates of each land by the letters its nights are written with. */
export const LAND_GATES: Readonly<Record<string, Readonly<Record<string, string>>>> = { greenford: GREENFORD_GATES, stonepass: STONEPASS_GATES, serpentine: SERPENTINE_GATES };
