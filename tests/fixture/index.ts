/**
 * The content the tests of the mechanics run on: the design's starting numbers, frozen. The game's
 * own numbers in `src/content` are tuned by the balance run and change; a test that says "a marauder
 * takes 5 a blow" is about the rule, not about today's balance.
 */
import type { Content } from '../../src/sim/defs';
import { BUILDINGS } from './buildings';
import { COMBAT } from './combat';
import { ECONOMY } from './economy';
import { GREENFORD } from './greenford';
import { KING } from './king';
import { UNITS } from './units';

export const CONTENT: Content = {
  economy: ECONOMY,
  buildings: BUILDINGS,
  lands: { [GREENFORD.id]: GREENFORD },
  mods: {},
  units: UNITS,
  combat: COMBAT,
  king: KING,
};

export { STR } from '../../src/content/strings.ru';
