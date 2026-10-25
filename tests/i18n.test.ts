import { describe, expect, it } from 'vitest';
import { createTranslator, resolveLanguage, type Dictionaries } from '../src/application/i18n';
import en from '../src/content/i18n/en.json';
import ru from '../src/content/i18n/ru.json';

const dictionaries: Dictionaries = { en, ru };

describe('resolveLanguage', () => {
  it('prefers the SDK language', () => {
    expect(resolveLanguage('ru', 'en-US')).toBe('ru');
  });

  it('falls back to the browser language when the SDK gives none or an unsupported one', () => {
    expect(resolveLanguage(null, 'ru-RU')).toBe('ru');
    expect(resolveLanguage('de', 'ru')).toBe('ru');
  });

  it('falls back to en when nothing is supported', () => {
    expect(resolveLanguage(null, 'de-DE')).toBe('en');
    expect(resolveLanguage(undefined, null)).toBe('en');
  });

  it('normalizes case and region separators', () => {
    expect(resolveLanguage('RU_ru', null)).toBe('ru');
  });
});

describe('createTranslator', () => {
  it('returns the string for the language', () => {
    expect(createTranslator(dictionaries, 'ru')('room.placeholder.title')).toBe('Гостиная');
  });

  it('substitutes params and keeps unknown placeholders', () => {
    const t = createTranslator(dictionaries, 'en');
    expect(t('room.placeholder.taps', { count: 3 })).toBe('Taps: 3');
    expect(t('room.placeholder.taps', { other: 1 })).toBe('Taps: {count}');
  });
});

describe('dictionaries', () => {
  it('en and ru have the same keys', () => {
    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
  });
});
