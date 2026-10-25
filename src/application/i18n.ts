import type en from '../content/i18n/en.json';

export const SUPPORTED_LANGUAGES = ['en', 'ru'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = 'en';

export type TranslationKey = keyof typeof en;
export type Dictionary = Readonly<Record<TranslationKey, string>>;
export type Dictionaries = Readonly<Record<Language, Dictionary>>;
export type TranslationParams = Readonly<Record<string, string | number>>;

/**
 * Keys built from ids (`style.loft`, `zone.sofa`, a client's `nameKey`). The content validator
 * checks that every such key exists in both dictionaries, so the cast is safe.
 */
export const keyOf = (key: string): TranslationKey => key as TranslationKey;

export type Translate = (key: TranslationKey, params?: TranslationParams) => string;

function toSupported(tag: string | null | undefined): Language | null {
  if (!tag) return null;
  const base = tag.trim().toLowerCase().split(/[-_]/)[0];
  return SUPPORTED_LANGUAGES.find((lang) => lang === base) ?? null;
}

/** Language priority (T10): platform SDK -> browser -> default. */
export function resolveLanguage(
  sdkLanguage: string | null | undefined,
  browserLanguage: string | null | undefined,
): Language {
  return toSupported(sdkLanguage) ?? toSupported(browserLanguage) ?? DEFAULT_LANGUAGE;
}

export function createTranslator(dictionaries: Dictionaries, language: Language): Translate {
  const dictionary = dictionaries[language];
  return (key, params) => {
    const template = dictionary[key];
    if (params === undefined) return template;
    return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
      const value = params[name];
      return value === undefined ? placeholder : String(value);
    });
  };
}
