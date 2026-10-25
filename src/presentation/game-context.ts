import type { RuntimeState } from '../application/runtime-state';
import type { Translate } from '../application/i18n';
import type { PlatformSdk } from '../ports';

/** Dependencies handed to every scene by constructor (scenes create nothing themselves). */
export interface GameContext {
  readonly platform: PlatformSdk;
  readonly runtime: RuntimeState;
  /** Translator for the language active right now; call again after a language change. */
  readonly translate: () => Translate;
}
