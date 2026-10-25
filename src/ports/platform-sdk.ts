export type Unsubscribe = () => void;

/** Boundary to the host platform (YouTube Playables SDK in release, DevPlatform in development). */
export interface PlatformSdk {
  /** Call once, after the first frame has been rendered. */
  firstFrameReady(): void;
  /** Call once, when the player can tap. */
  gameReady(): void;
  onPause(listener: () => void): Unsubscribe;
  onResume(listener: () => void): Unsubscribe;
  isAudioEnabled(): boolean;
  onAudioEnabledChange(listener: (enabled: boolean) => void): Unsubscribe;
  /** Raw language tag from the platform (e.g. "ru", "en-US"), null when the platform gives none. */
  getLanguage(): string | null;
  onLanguageChange(listener: (language: string | null) => void): Unsubscribe;
  saveData(data: string): Promise<void>;
  loadData(): Promise<string | null>;
}
