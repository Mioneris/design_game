import type { PlatformSdk, SaveStore, Unsubscribe } from '../../ports';

type Listeners<T extends unknown[]> = Set<(...args: T) => void>;

function subscribe<T extends unknown[]>(
  set: Listeners<T>,
  listener: (...args: T) => void,
): Unsubscribe {
  set.add(listener);
  return () => set.delete(listener);
}

/** PlatformSdk stand-in for development and preview; the dev panel drives it. */
export class DevPlatform implements PlatformSdk {
  private readonly pauseListeners: Listeners<[]> = new Set();
  private readonly resumeListeners: Listeners<[]> = new Set();
  private readonly audioListeners: Listeners<[boolean]> = new Set();
  private readonly languageListeners: Listeners<[string | null]> = new Set();
  private readonly logListeners: Listeners<[string]> = new Set();
  private audioEnabled = true;
  private language: string | null = null;

  constructor(private readonly saveStore: SaveStore) {}

  firstFrameReady(): void {
    this.log('firstFrameReady');
  }

  gameReady(): void {
    this.log('gameReady');
  }

  onPause(listener: () => void): Unsubscribe {
    return subscribe(this.pauseListeners, listener);
  }

  onResume(listener: () => void): Unsubscribe {
    return subscribe(this.resumeListeners, listener);
  }

  isAudioEnabled(): boolean {
    return this.audioEnabled;
  }

  onAudioEnabledChange(listener: (enabled: boolean) => void): Unsubscribe {
    return subscribe(this.audioListeners, listener);
  }

  getLanguage(): string | null {
    return this.language;
  }

  onLanguageChange(listener: (language: string | null) => void): Unsubscribe {
    return subscribe(this.languageListeners, listener);
  }

  saveData(data: string): Promise<void> {
    return this.saveStore.save(data);
  }

  loadData(): Promise<string | null> {
    return this.saveStore.load();
  }

  // Dev-panel controls (not part of the PlatformSdk port).

  onLog(listener: (line: string) => void): Unsubscribe {
    return subscribe(this.logListeners, listener);
  }

  simulatePause(): void {
    this.log('SDK pause');
    this.pauseListeners.forEach((listener) => listener());
  }

  simulateResume(): void {
    this.log('SDK resume');
    this.resumeListeners.forEach((listener) => listener());
  }

  setAudioEnabled(enabled: boolean): void {
    this.audioEnabled = enabled;
    this.log(`SDK audio ${enabled ? 'on' : 'off'}`);
    this.audioListeners.forEach((listener) => listener(enabled));
  }

  setLanguage(language: string | null): void {
    this.language = language;
    this.log(`SDK language ${language ?? '(none)'}`);
    this.languageListeners.forEach((listener) => listener(language));
  }

  private log(line: string): void {
    console.info(`[DevPlatform] ${line}`);
    this.logListeners.forEach((listener) => listener(line));
  }
}
