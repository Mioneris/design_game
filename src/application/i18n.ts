import type en from '../content/i18n/en.json';

export const SUPPORTED_LANGUAGES = ['en', 'ru'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = 'en';

/**
 * Each language under its own name (platform rule 3.4.4: the selector is found without knowing the
 * language on screen). The same in every language by definition, so not an i18n key.
 */
export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = { en: 'English', ru: 'Русский' };

export type TranslationKey = keyof typeof en;

/**
 * Keys written in EN only and shown as they are in every language. The name of the game must be the
 * one of the store listing (platform rule 3.5.1), so renaming the game is one edit of `en.json`.
 */
export const UNTRANSLATED_KEYS = ['game.title'] as const;
type UntranslatedKey = (typeof UNTRANSLATED_KEYS)[number];

export type Dictionary = Readonly<Record<TranslationKey, string>>;
/** A language other than EN: everything but the untranslated keys, which come from EN. */
export type LocalDictionary = Readonly<Record<Exclude<TranslationKey, UntranslatedKey>, string>>;
export type Dictionaries = Readonly<
  { en: Dictionary } & Record<Exclude<Language, 'en'>, LocalDictionary>
>;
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

/** Language priority (R3, platform rule 3.4.2): platform SDK -> default. The browser is not asked. */
export function resolveLanguage(sdkLanguage: string | null | undefined): Language {
  return toSupported(sdkLanguage) ?? DEFAULT_LANGUAGE;
}

export function createTranslator(dictionaries: Dictionaries, language: Language): Translate {
  const dictionary: Partial<Dictionary> = dictionaries[language];
  return (key, params) => {
    const template = dictionary[key] ?? dictionaries.en[key];
    if (params === undefined) return template;
    return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
      const value = params[name];
      return value === undefined ? placeholder : String(value);
    });
  };
}

/**
 * The wish line of an order: `{style}` is the wished style, `{rooms}` names the rooms of the order
 * in the accusative (`room.<type>.acc`), two of them joined by `order.rooms.pair`. A manual wish
 * that has no `{rooms}` simply leaves it out.
 */
export function wishText(
  t: Translate,
  wishKey: string,
  styleId: string,
  roomTypeIds: readonly string[],
): string {
  const names = roomTypeIds.map((id) => t(keyOf(`room.${id}.acc`)));
  const [first, second] = names;
  const rooms =
    first !== undefined && second !== undefined
      ? t(keyOf('order.rooms.pair'), { a: first, b: second })
      : (first ?? '');
  return t(keyOf(wishKey), { style: t(keyOf(`style.${styleId}`)), rooms });
}
