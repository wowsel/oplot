import { describe, expect, it } from 'vitest';
import { STR_EN } from '../../src/content/strings.en';
import { STR as STR_RU } from '../../src/content/strings.ru';
import { pickLang } from '../../src/ui/lang';
import { EN, REJECT_EN } from '../../src/ui/strings.en';
import { REJECT_RU, RU } from '../../src/ui/strings.ru';

/** The numbers written in a text with digits, the fraction by a point, in order of size. */
const numbers = (t: string): string[] => (t.replace(/(\d),(\d)/g, '$1.$2').match(/\d+(?:\.\d+)?/g) ?? []).sort();

/** The marks a function of a table was called with that are found in what it said. */
const MARKS = [731, 842, 953, 164, 275, 386];
const found = (out: unknown): string => MARKS.filter((m) => JSON.stringify(out).includes(String(m))).join();
function call(fn: (...a: never[]) => unknown): { said: unknown; read: string[] } {
  const args = MARKS.slice(0, Math.max(1, fn.length));
  try {
    return { said: (fn as (...a: unknown[]) => unknown)(...args), read: [] };
  } catch { /* it wants words, or a record of numbers */ }
  try {
    return { said: (fn as (...a: unknown[]) => unknown)(...args.map(String)), read: [] };
  } catch { /* a record */ }
  const read: string[] = [];
  const record = new Proxy({}, { get: (_, key) => { read.push(String(key)); return MARKS[read.length % MARKS.length]; } });
  return { said: (fn as (...a: unknown[]) => unknown)(record), read: [...new Set(read)].sort() };
}

/** Walks two tables side by side: the same keys, the same kinds of things, the same things put into what is said. */
function alike(ru: unknown, en: unknown, path: string): void {
  expect(typeof en, path).toBe(typeof ru);
  if (typeof ru === 'function') {
    const a = ru as (...x: never[]) => unknown, b = en as (...x: never[]) => unknown;
    expect(b.length, `${path}: how many things it takes`).toBe(a.length);
    const x = call(a), y = call(b);
    expect(found(y.said), `${path}: what it puts into the text`).toBe(found(x.said));
    expect(y.read, `${path}: what it reads`).toEqual(x.read);
    expect(Array.isArray(y.said), path).toBe(Array.isArray(x.said));
    if (Array.isArray(x.said)) expect((y.said as unknown[]).length, `${path}: lines`).toBe(x.said.length);
    return;
  }
  if (typeof ru === 'string') {
    expect((en as string).trim() === '', `${path}: empty in one, said in the other`).toBe(ru.trim() === '');
    return;
  }
  if (Array.isArray(ru)) {
    expect(Array.isArray(en), path).toBe(true);
    expect((en as unknown[]).length, `${path}: length`).toBe(ru.length);
    ru.forEach((v, i) => alike(v, (en as unknown[])[i], `${path}[${i}]`));
    return;
  }
  expect(Object.keys(en as object).sort(), `${path}: keys`).toEqual(Object.keys(ru as object).sort());
  for (const key of Object.keys(ru as object)) alike((ru as Record<string, unknown>)[key], (en as Record<string, unknown>)[key], `${path}.${key}`);
}

/** Every text of a table, with its functions called. */
const texts = (v: unknown): string[] => (typeof v === 'string' ? [v] : typeof v === 'function' ? [JSON.stringify(call(v as (...a: never[]) => unknown).said)]
  : Object.values(v as object).flatMap(texts));

describe('the two languages', () => {
  it('the interface: the same keys, the same shapes, the same numbers and names put into every line', () => {
    alike(RU, EN, 'UI');
    alike(REJECT_RU, REJECT_EN, 'REJECT');
  });

  it('the content: the same keys, and the same numbers in every line', () => {
    expect(Object.keys(STR_EN).sort()).toEqual(Object.keys(STR_RU).sort());
    for (const key of Object.keys(STR_RU)) {
      expect(STR_EN[key].trim(), key).not.toBe('');
      expect(numbers(STR_EN[key]), key).toEqual(numbers(STR_RU[key]));
      // A perk's price is told on a line of its own in both.
      expect(STR_EN[key].split('\n').length, key).toBe(STR_RU[key].split('\n').length);
    }
  });

  it('the English tables have no Russian letter but the name of the other language', () => {
    const { langSwitch, ...rest } = EN;
    expect(langSwitch).toBe('Русский');
    expect(RU.langSwitch).toBe('English');
    for (const t of [...texts(rest), ...Object.values(REJECT_EN), ...Object.values(STR_EN)]) expect(t, t).not.toMatch(/[А-Яа-яЁё«»]/);
  });

  it('plurals in English', () => {
    expect(EN.nights(1)).toBe('1 night');
    expect(EN.nights(2)).toBe('2 nights');
    expect(EN.times(1)).toBe('once');
    expect(EN.times(5)).toBe('5 times');
    expect(EN.debtLeft(1)).toBe('1 more morning');
    expect(EN.debtLeft(3)).toBe('3 more mornings');
    expect(EN.debtLeft(0)).toBe('debt paid');
  });

  it('the language is the address\'s, else the remembered one, else the browser\'s: Russian for a Russian browser, English for any other', () => {
    expect(pickLang(null, null, ['ru-RU', 'en-US'])).toBe('ru');
    expect(pickLang(null, null, ['ru'])).toBe('ru');
    expect(pickLang(null, null, ['en-US', 'ru'])).toBe('en');
    expect(pickLang(null, null, ['de-DE', 'ru'])).toBe('ru');
    expect(pickLang(null, null, ['de-DE', 'fr'])).toBe('en');
    expect(pickLang(null, null, [])).toBe('en');
    expect(pickLang(null, 'en', ['ru-RU'])).toBe('en');
    expect(pickLang(null, 'ru', ['en-US'])).toBe('ru');
    expect(pickLang('en', 'ru', ['ru-RU'])).toBe('en');
    expect(pickLang('xx', 'yy', ['ru-RU'])).toBe('ru');
  });
});
