import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../src/content/i18n/en.json';
import ru from '../src/content/i18n/ru.json';
import { UNTRANSLATED_KEYS } from '../src/application/i18n';

const dictionaries = { en, ru } as Record<string, Record<string, string>>;

/** Every .ts file under `dir`. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : path.endsWith('.ts') ? [path] : [];
  });
}

const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

/** The unicode-range of the two font files (src/assets/fonts/fonts.css): what Rubik can draw. */
function fontCovers(char: string): boolean {
  const code = char.codePointAt(0)!;
  const css = readFileSync(new URL('../src/assets/fonts/fonts.css', import.meta.url), 'utf8');
  const ranges = [...css.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/g)].map(
    (m) => [parseInt(m[1]!, 16), parseInt(m[2] ?? m[1]!, 16)] as const,
  );
  return ranges.some(([from, to]) => code >= from && code <= to);
}

describe('i18n quality (EN + RU)', () => {
  for (const [lang, dictionary] of Object.entries(dictionaries)) {
    it(`${lang}: no empty or untrimmed values`, () => {
      for (const [key, value] of Object.entries(dictionary)) {
        expect(value.trim(), key).not.toBe('');
        expect(value, key).toBe(value.trim());
        expect(value, key).not.toMatch(/ {2,}/);
      }
    });

    it(`${lang}: every character is in the font`, () => {
      const missing = new Set<string>();
      for (const value of Object.values(dictionary)) {
        for (const char of value) if (!fontCovers(char)) missing.add(char);
      }
      expect([...missing]).toEqual([]);
    });
  }

  it('en and ru use the same placeholders in every string', () => {
    const untranslated = new Set<string>(UNTRANSLATED_KEYS);
    for (const key of Object.keys(en).filter((k) => !untranslated.has(k))) {
      expect(placeholders(ru[key as keyof typeof ru]), key).toEqual(
        placeholders(en[key as keyof typeof en]),
      );
    }
  });

  it('ru strings are Russian and en strings carry no Cyrillic', () => {
    for (const [key, value] of Object.entries(en)) expect(value, key).not.toMatch(/[А-Яа-яЁё]/);
    // A Russian string with no Cyrillic at all is an untranslated copy (names and numbers aside).
    const same = Object.entries(ru).filter(([key, value]) => value === en[key as keyof typeof en]);
    for (const [key, value] of same)
      expect(value.replace(/\{\w+\}/g, ''), key).not.toMatch(/[A-Za-z]{4,}/);
  });

  it('every key written out in the code exists in both dictionaries', () => {
    const used = new Set<string>();
    for (const file of sources(new URL('../src', import.meta.url).pathname)) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/\bt\(\s*(?:keyOf\(\s*)?'([a-zA-Z][\w.]*)'/g)) used.add(m[1]!);
    }
    const untranslated = new Set<string>(UNTRANSLATED_KEYS);
    const missing = [...used].filter(
      (key) => !(key in en) || (!(key in ru) && !untranslated.has(key)),
    );
    expect(missing).toEqual([]);
  });
});
