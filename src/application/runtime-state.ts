import type { PlatformSdk, Unsubscribe } from '../ports';
import { resolveLanguage, type Language } from './i18n';

export interface RuntimeSnapshot {
  readonly paused: boolean;
  readonly audioEnabled: boolean;
  readonly language: Language;
}

type Listener = (snapshot: RuntimeSnapshot) => void;

/** Platform-driven state the presentation layer mirrors: pause, audio, language. */
export class RuntimeState {
  private snapshot: RuntimeSnapshot;
  private readonly listeners = new Set<Listener>();
  private readonly subscriptions: Unsubscribe[] = [];

  constructor(
    private readonly platform: PlatformSdk,
    private readonly browserLanguage: string | null,
  ) {
    this.snapshot = {
      paused: false,
      audioEnabled: platform.isAudioEnabled(),
      language: resolveLanguage(platform.getLanguage(), browserLanguage),
    };
    this.subscriptions.push(
      platform.onPause(() => this.update({ paused: true })),
      platform.onResume(() => this.update({ paused: false })),
      platform.onAudioEnabledChange((audioEnabled) => this.update({ audioEnabled })),
      platform.onLanguageChange((sdkLanguage) =>
        this.update({ language: resolveLanguage(sdkLanguage, this.browserLanguage) }),
      ),
    );
  }

  get current(): RuntimeSnapshot {
    return this.snapshot;
  }

  subscribe(listener: Listener): Unsubscribe {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    this.subscriptions.forEach((unsubscribe) => unsubscribe());
    this.subscriptions.length = 0;
    this.listeners.clear();
  }

  private update(patch: Partial<RuntimeSnapshot>): void {
    const next = { ...this.snapshot, ...patch };
    if (
      next.paused === this.snapshot.paused &&
      next.audioEnabled === this.snapshot.audioEnabled &&
      next.language === this.snapshot.language
    ) {
      return;
    }
    this.snapshot = next;
    this.listeners.forEach((listener) => listener(next));
  }
}
