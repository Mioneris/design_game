import type { Language } from './i18n';

/**
 * What the player sets on the settings panel of the hub. Saved with the game (v5). The platform
 * keeps its own say: sound is on only when both the platform and the player allow it.
 */
export interface Settings {
  readonly sound: boolean;
  /** The language picked by hand; null leaves it to the platform and the browser (T10). */
  readonly language: Language | null;
}

export const DEFAULT_SETTINGS: Settings = { sound: true, language: null };
