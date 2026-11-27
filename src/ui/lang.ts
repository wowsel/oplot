/**
 * The language of the game: Russian or English. Chosen once, when the page loads — from the address
 * (`?lang=en`), else from what the player chose before, else from the browser: Russian for a browser
 * that asks for Russian first among the two, English for every other. A change is remembered and the
 * page is loaded anew: every text of the game is then in the other language, with nothing to redraw
 * by hand.
 */
export type Lang = 'ru' | 'en';

/** Where the choice is kept: beside the game's own keys, read before anything else of the game. */
export const LANG_KEY = 'oplot.lang';

const known = (v: unknown): v is Lang => v === 'ru' || v === 'en';

/** The language for an address, a remembered choice and the browser's list of languages. */
export function pickLang(asked: string | null, stored: string | null, browser: readonly string[]): Lang {
  if (known(asked)) return asked;
  if (known(stored)) return stored;
  // The first of the browser's languages that is one of the two decides; a browser with neither reads English.
  for (const tag of browser) {
    const base = tag.toLowerCase().split('-')[0];
    if (known(base)) return base;
  }
  return 'en';
}

function detect(): Lang {
  // The checks of the code read the Russian table, whatever machine runs them.
  if (import.meta.env?.MODE === 'test') return 'ru';
  if (typeof window === 'undefined') return 'ru';
  let asked: string | null = null;
  let stored: string | null = null;
  try {
    asked = new URLSearchParams(window.location.search).get('lang');
  } catch { /* no address to read */ }
  try {
    stored = window.localStorage.getItem(LANG_KEY);
  } catch { /* no storage: the browser decides every time */ }
  const nav = window.navigator;
  return pickLang(asked, stored, nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : []);
}

/** The language of this page. */
export const LANG: Lang = detect();

/** The other one: what the switch offers. */
export const otherLang = (lang: Lang): Lang => (lang === 'ru' ? 'en' : 'ru');

/** Remembers the language and loads the page anew in it. A language asked for in the address is taken out of it: the choice now rules. */
export function switchLang(to: Lang): void {
  try {
    window.localStorage.setItem(LANG_KEY, to);
  } catch { /* not remembered: it holds for this page through the address */ }
  const url = new URL(window.location.href);
  let kept = false;
  try {
    kept = window.localStorage.getItem(LANG_KEY) === to;
  } catch { /* as above */ }
  if (kept) url.searchParams.delete('lang'); else url.searchParams.set('lang', to);
  if (url.href === window.location.href) window.location.reload(); else window.location.replace(url.href);
}
