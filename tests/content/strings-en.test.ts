/** The English table of the content's texts holds the same keys as the Russian one, and no empty line. */
import { describe, expect, it } from 'vitest';
import { STR_EN } from '../../src/content/strings.en';
import { STR } from '../../src/content/strings.ru';

describe('the content\'s texts in English', () => {
  it('have every key of the Russian table and no other', () => {
    expect(Object.keys(STR_EN).sort()).toEqual(Object.keys(STR).sort());
  });

  it('have no empty line, and the same numbers in a line as the Russian one', () => {
    const numbers = (text: string): string[] => (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.')).sort();
    for (const [key, text] of Object.entries(STR_EN)) {
      expect(text.trim(), key).not.toBe('');
      expect(numbers(text), key).toEqual(numbers(STR[key] ?? ''));
    }
  });
});
