import { describe, expect, it } from 'vitest';
import {
  createTranslator,
  resolveLanguage,
  UNTRANSLATED_KEYS,
  type Dictionaries,
} from '../src/application/i18n';
import en from '../src/content/i18n/en.json';
import ru from '../src/content/i18n/ru.json';

const dictionaries: Dictionaries = { en, ru };

describe('resolveLanguage', () => {
  it('takes the SDK language', () => {
    expect(resolveLanguage('ru')).toBe('ru');
  });

  it('falls back to en when the SDK gives none or an unsupported one (R3: no browser step)', () => {
    expect(resolveLanguage(null)).toBe('en');
    expect(resolveLanguage(undefined)).toBe('en');
    expect(resolveLanguage('de')).toBe('en');
  });

  it('normalizes case and region separators', () => {
    expect(resolveLanguage('RU_ru')).toBe('ru');
    expect(resolveLanguage('en-US')).toBe('en');
  });
});

describe('createTranslator', () => {
  it('returns the string for the language', () => {
    expect(createTranslator(dictionaries, 'ru')('room.living')).toBe('Гостиная');
  });

  it('substitutes params and keeps unknown placeholders', () => {
    const t = createTranslator(dictionaries, 'en');
    expect(t('room.progress', { chosen: 3, total: 7 })).toBe('3 of 7');
    expect(t('room.progress', { other: 1 })).toBe('{chosen} of {total}');
  });
});

describe('dictionaries', () => {
  it('en and ru have the same keys, but for the untranslated ones (EN only)', () => {
    const untranslated = new Set<string>(UNTRANSLATED_KEYS);
    expect(Object.keys(ru).sort()).toEqual(
      Object.keys(en)
        .filter((key) => !untranslated.has(key))
        .sort(),
    );
  });

  it('the name of the game is one EN key, shown as it is in every language (3.5.1)', () => {
    expect(UNTRANSLATED_KEYS).toContain('game.title');
    expect(createTranslator(dictionaries, 'ru')('game.title')).toBe(en['game.title']);
  });
});
