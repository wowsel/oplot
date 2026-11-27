/**
 * «Цена ошибки». A building that falls in the night is a ruin in the morning — all but the walls and
 * the castle — and is raised for half of what was put into it. A flag only; the rule of ruins is the
 * simulation's (`staysRuined`). Not for a land where nothing is built.
 */
import type { ModDef } from '../../sim/mods/types';

export const COST_OF_ERROR: ModDef = {
  id: 'costOfError',
  kind: 'mutation',
  scorePct: 30,
  notOnMarch: true,
  flags: ['allBuildingsRuin'],
};
