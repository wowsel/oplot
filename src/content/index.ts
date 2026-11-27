import type { Content } from '../sim/defs';
import { BUILDINGS } from './buildings';
import { COMBAT } from './combat';
import { ECONOMY } from './economy';
import { KING } from './king';
import { MUTATIONS } from './mutations';
import { PERKS } from './perks';
import { GREENFORD } from './lands/greenford';
import { SERPENTINE } from './lands/serpentine';
import { STONEPASS } from './lands/stonepass';
import { UNITS } from './units';

export const CONTENT: Content = {
  economy: ECONOMY,
  buildings: BUILDINGS,
  // In the order the screen of lands shows them: the first land first.
  lands: { [GREENFORD.id]: GREENFORD, [STONEPASS.id]: STONEPASS, [SERPENTINE.id]: SERPENTINE },
  // The perks, then the mutations: whoever takes the first modifier takes a perk.
  mods: { ...PERKS, ...MUTATIONS },
  units: UNITS,
  combat: COMBAT,
  king: KING,
};

export { STR } from './strings.ru';
