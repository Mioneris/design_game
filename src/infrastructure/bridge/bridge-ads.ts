import type { AdResult, Ads } from '../../ports';
import { BRIDGE_EVENT, type BridgeAdState, type BridgeLike } from './bridge-like';

/** Times for telling an ad that never started from one that is loading (TODO(gate): measure on the platform). */
export const AD_START_TIMEOUT_MS = 5000;
export const AD_LOAD_TIMEOUT_MS = 15000;
/** `rewarded` seen, `closed` not: the reward stands after this long. */
export const AD_CLOSE_GRACE_MS = 3000;
/** After the ad the platform lifts its pause; the game waits for it this long at most. */
export const AD_RESUME_WAIT_MS = 1000;

export interface BridgeAdsOptions {
  /** Runs before every ad: the save is written first, the page may not come back. */
  readonly beforeShow?: () => Promise<void>;
}

type Kind = 'interstitial' | 'rewarded';

/**
 * Ads over Bridge (docs/PLAYABLES.md, Б.6). `show*` return nothing: the outcome is read from the
 * state events. Bridge decides whether an interstitial is shown at all (it has its own minimum
 * delay); a show that does not start is `unavailable`. Only `rewarded` earns a reward (2.2.5).
 */
export class BridgeAds implements Ads {
  private busy = false;

  constructor(
    private readonly bridge: BridgeLike,
    private readonly options: BridgeAdsOptions = {},
  ) {}

  isRewardedSupported(): boolean {
    return this.bridge.advertisement.isRewardedSupported === true;
  }

  showInterstitial(): Promise<AdResult> {
    return this.run('interstitial');
  }

  showRewarded(): Promise<AdResult> {
    return this.run('rewarded');
  }

  private async run(kind: Kind): Promise<AdResult> {
    const ad = this.bridge.advertisement;
    const supported = kind === 'interstitial' ? ad.isInterstitialSupported : ad.isRewardedSupported;
    if (!supported || this.busy) return 'unavailable';
    this.busy = true;
    try {
      try {
        await this.options.beforeShow?.();
      } catch (error) {
        console.warn('[bridge] save before the ad failed', error);
      }
      const result = await this.watch(kind);
      // The platform pauses the game for the ad and lifts it after; a reward granted while the
      // scenes are still paused would be dropped by them.
      await this.untilResumed();
      return result;
    } finally {
      this.busy = false;
    }
  }

  private watch(kind: Kind): Promise<AdResult> {
    const ad = this.bridge.advertisement;
    const event =
      kind === 'interstitial' ? BRIDGE_EVENT.interstitialState : BRIDGE_EVENT.rewardedState;
    return new Promise<AdResult>((resolve) => {
      let opened = false;
      let rewarded = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const finish = (result: AdResult): void => {
        clearTimeout(timer);
        ad.off(event, onState);
        resolve(result);
      };
      const arm = (ms: number, result: AdResult): void => {
        clearTimeout(timer);
        timer = setTimeout(() => finish(result), ms);
      };
      const onState = (state: BridgeAdState): void => {
        switch (state) {
          case 'loading':
            if (!opened) arm(AD_LOAD_TIMEOUT_MS, 'unavailable');
            break;
          case 'opened':
            opened = true;
            clearTimeout(timer);
            break;
          case 'rewarded':
            rewarded = true;
            arm(AD_CLOSE_GRACE_MS, 'watched');
            break;
          case 'closed':
            if (rewarded || (kind === 'interstitial' && opened)) finish('watched');
            else finish(kind === 'interstitial' ? 'unavailable' : 'closed');
            break;
          case 'failed':
            finish(rewarded ? 'watched' : 'error');
            break;
        }
      };

      ad.on(event, onState);
      arm(AD_START_TIMEOUT_MS, 'unavailable');
      try {
        if (kind === 'interstitial') ad.showInterstitial();
        else ad.showRewarded();
      } catch (error) {
        console.warn(`[bridge] ${kind} did not start`, error);
        finish('error');
      }
    });
  }

  private untilResumed(): Promise<void> {
    const platform = this.bridge.platform;
    if (!platform.isPaused) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        platform.off(BRIDGE_EVENT.pauseState, onPause);
        resolve();
      };
      const onPause = (paused: boolean): void => {
        if (!paused) done();
      };
      const timer = setTimeout(done, AD_RESUME_WAIT_MS);
      platform.on(BRIDGE_EVENT.pauseState, onPause);
    });
  }
}
