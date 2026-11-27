/**
 * The texts of the game in the player's language (see `lang.ts`): the interface's own (`UI`, `REJECT`)
 * and the content's (`STR`: names and descriptions of units, buildings, perks, lands). Everything that
 * shows a word imports it from here, never from a table of one language.
 */
import { STR as STR_RU } from '../content/strings.ru';
import { STR_EN } from '../content/strings.en';
import { LANG } from './lang';
import { EN, REJECT_EN } from './strings.en';
import { REJECT_RU, RU } from './strings.ru';

export type UiTable = typeof RU;

export const UI: UiTable = LANG === 'en' ? EN : RU;
export const REJECT = LANG === 'en' ? REJECT_EN : REJECT_RU;
export const STR: Record<string, string> = LANG === 'en' ? STR_EN : STR_RU;
