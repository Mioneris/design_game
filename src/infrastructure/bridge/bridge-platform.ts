import type { PlatformSdk, SaveStore, Unsubscribe } from '../../ports';
import { BRIDGE_EVENT, BRIDGE_MESSAGE_GAME_READY, type BridgeLike } from './bridge-like';

/** PlatformSdk over Playgama Bridge (docs/PLAYABLES.md, Б.4). */
export class BridgePlatform implements PlatformSdk {
  private gameReadySent = false;
  /** Read once after initialization (required step S3). */
  private readonly language: string | null;

  constructor(
    private readonly bridge: BridgeLike,
    private readonly saveStore: SaveStore,
  ) {
    this.language = bridge.platform.language || null;
  }

  /** Bridge has no counterpart of this signal; the platform learns of the first frame from `game_ready`. */
  firstFrameReady(): void {}

  gameReady(): void {
    if (this.gameReadySent) return;
    this.gameReadySent = true;
    try {
      this.bridge.platform.sendMessage(BRIDGE_MESSAGE_GAME_READY).catch(warn);
    } catch (error) {
      warn(error);
    }
  }

  onPause(listener: () => void): Unsubscribe {
    // An ad already on screen when the game subscribes counts as a pause that has begun.
    if (this.bridge.platform.isPaused) queueMicrotask(listener);
    return this.listen(BRIDGE_EVENT.pauseState, (paused) => paused && listener());
  }

  onResume(listener: () => void): Unsubscribe {
    return this.listen(BRIDGE_EVENT.pauseState, (paused) => !paused && listener());
  }

  isAudioEnabled(): boolean {
    return this.bridge.platform.isAudioEnabled !== false;
  }

  onAudioEnabledChange(listener: (enabled: boolean) => void): Unsubscribe {
    return this.listen(BRIDGE_EVENT.audioState, (enabled) => listener(enabled));
  }

  getLanguage(): string | null {
    return this.language;
  }

  /** Bridge has no language-change event. */
  onLanguageChange(): Unsubscribe {
    return () => undefined;
  }

  saveData(data: string): Promise<void> {
    return this.saveStore.save(data);
  }

  loadData(): Promise<string | null> {
    return this.saveStore.load();
  }

  private listen(event: string, handler: (value: boolean) => unknown): Unsubscribe {
    const listener = (value: boolean): void => void handler(value);
    this.bridge.platform.on(event, listener);
    return () => this.bridge.platform.off(event, listener);
  }
}

function warn(error: unknown): void {
  console.warn('[bridge] game_ready was not delivered', error);
}
