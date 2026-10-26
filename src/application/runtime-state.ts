import type { PlatformSdk, Unsubscribe } from '../ports';
import { resolveLanguage, type Language } from './i18n';
import { DEFAULT_SETTINGS, type Settings } from './settings';

export interface RuntimeSnapshot {
  readonly paused: boolean;
  readonly audioEnabled: boolean;
  readonly language: Language;
}

type Listener = (snapshot: RuntimeSnapshot) => void;

/**
 * Platform-driven state the presentation layer mirrors: pause, audio, language. The player's
 * settings sit on top: sound is on only when platform and player both allow it, and a language
 * picked by hand wins over the platform's and the browser's (T10).
 */
export class RuntimeState {
  private snapshot: RuntimeSnapshot;
  private paused = false;
  private platformAudio: boolean;
  private platformLanguage: string | null;
  private readonly listeners = new Set<Listener>();
  private readonly subscriptions: Unsubscribe[] = [];

  constructor(
    private readonly platform: PlatformSdk,
    private readonly browserLanguage: string | null,
    private settings: Settings = DEFAULT_SETTINGS,
  ) {
    this.platformAudio = platform.isAudioEnabled();
    this.platformLanguage = platform.getLanguage();
    this.snapshot = this.compute();
    this.subscriptions.push(
      platform.onPause(() => this.update(() => (this.paused = true))),
      platform.onResume(() => this.update(() => (this.paused = false))),
      platform.onAudioEnabledChange((enabled) => this.update(() => (this.platformAudio = enabled))),
      platform.onLanguageChange((language) =>
        this.update(() => (this.platformLanguage = language)),
      ),
    );
  }

  get current(): RuntimeSnapshot {
    return this.snapshot;
  }

  /** The settings panel changed something. */
  applySettings(settings: Settings): void {
    this.update(() => (this.settings = settings));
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

  private compute(): RuntimeSnapshot {
    return {
      paused: this.paused,
      audioEnabled: this.platformAudio && this.settings.sound,
      language:
        this.settings.language ?? resolveLanguage(this.platformLanguage, this.browserLanguage),
    };
  }

  private update(change: () => unknown): void {
    change();
    const next = this.compute();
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
