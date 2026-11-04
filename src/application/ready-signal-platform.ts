import type { PlatformSdk, Unsubscribe } from '../ports';

/**
 * PlatformSdk decorator that also tells the game itself when `gameReady` has been sent (Р6a): what
 * the first screen does not need (the sound) is loaded only after that, so it never holds up the
 * start.
 */
export class ReadySignalPlatform implements PlatformSdk {
  readonly ready: Promise<void>;
  private resolveReady!: () => void;

  constructor(private readonly inner: PlatformSdk) {
    this.ready = new Promise((resolve) => (this.resolveReady = resolve));
  }

  firstFrameReady(): void {
    this.inner.firstFrameReady();
  }

  gameReady(): void {
    this.inner.gameReady();
    this.resolveReady();
  }

  onPause(listener: () => void): Unsubscribe {
    return this.inner.onPause(listener);
  }

  onResume(listener: () => void): Unsubscribe {
    return this.inner.onResume(listener);
  }

  isAudioEnabled(): boolean {
    return this.inner.isAudioEnabled();
  }

  onAudioEnabledChange(listener: (enabled: boolean) => void): Unsubscribe {
    return this.inner.onAudioEnabledChange(listener);
  }

  getLanguage(): string | null {
    return this.inner.getLanguage();
  }

  onLanguageChange(listener: (language: string | null) => void): Unsubscribe {
    return this.inner.onLanguageChange(listener);
  }

  saveData(data: string): Promise<void> {
    return this.inner.saveData(data);
  }

  loadData(): Promise<string | null> {
    return this.inner.loadData();
  }
}
