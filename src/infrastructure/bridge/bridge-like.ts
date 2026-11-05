/**
 * The part of Playgama Bridge 2.4.0 the adapters use (docs/PLAYABLES.md, section Б). The adapters
 * take this instead of the global `bridge`, so tests pass a fake and nothing else sees the package.
 * Event and state names are the package's own strings (`@playgama/bridge/constants`); a test keeps
 * them in step with the installed version.
 */
export const BRIDGE_EVENT = {
  pauseState: 'pause_state_changed',
  audioState: 'audio_state_changed',
  interstitialState: 'interstitial_state_changed',
  rewardedState: 'rewarded_state_changed',
} as const;

export const BRIDGE_MESSAGE_GAME_READY = 'game_ready';

export type BridgeAdState = 'loading' | 'opened' | 'closed' | 'failed' | 'rewarded';

export interface BridgeLike {
  readonly platform: {
    readonly language: string;
    readonly isAudioEnabled: boolean;
    readonly isPaused: boolean;
    sendMessage(message: string): Promise<unknown>;
    on(event: string, listener: (value: boolean) => void): void;
    off(event: string, listener: (value: boolean) => void): void;
  };
  readonly storage: {
    get(keys: string[], tryParseJson?: boolean): Promise<unknown>;
    set(keys: string[], values: unknown[]): Promise<void>;
    delete(keys: string[]): Promise<void>;
  };
  readonly advertisement: {
    readonly isInterstitialSupported: boolean;
    readonly isRewardedSupported: boolean;
    showInterstitial(): void;
    showRewarded(): void;
    on(event: string, listener: (state: BridgeAdState) => void): void;
    off(event: string, listener: (state: BridgeAdState) => void): void;
  };
  /** Custom events (Bridge 2.3.0+): queued by Bridge and sent in batches, on Playgama only (В.2). */
  readonly analytics: {
    send(eventName: string, data?: Record<string, unknown>): void;
  };
  /** Goes into `meta.game_version` of every analytics batch (Bridge 2.1.0+; a setter only). */
  gameVersion: string | null;
}

/** The global `bridge` object: the adapters' view plus the one call that starts it. */
export interface BridgeRuntime extends BridgeLike {
  initialize(): Promise<void>;
}
