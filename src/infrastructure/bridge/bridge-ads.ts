import { AdTrace } from '../../application/ad-trace';
import type { AdResult, Ads } from '../../ports';
import { BRIDGE_EVENT, type BridgeAdState, type BridgeLike } from './bridge-like';

/** Times for telling an ad that never started from one that is loading (TODO(gate): measure on the platform). */
export const AD_START_TIMEOUT_MS = 5000;
export const AD_LOAD_TIMEOUT_MS = 15000;
/** `rewarded` seen, `closed` not: the reward stands after this long. */
export const AD_CLOSE_GRACE_MS = 3000;
/**
 * `closed` seen, `rewarded` not: the platform may still send it (Playgama relays the two states
 * from its own page, in either order). A `rewarded` within this long is a watched ad
 * (TODO(gate): measure on the platform, Р6a).
 */
export const AD_LATE_REWARD_MS = 3000;
/** After the ad the platform lifts its pause; the game waits for it this long at most, counted from the close. */
export const AD_RESUME_WAIT_MS = 1000;

export interface BridgeAdsOptions {
  /** Runs before every ad: the save is written first, the page may not come back. */
  readonly beforeShow?: () => Promise<void>;
  /** The journal of ads; one of its own when not given. */
  readonly trace?: AdTrace;
  readonly now?: () => number;
}

type Kind = 'interstitial' | 'rewarded';

/**
 * Ads over Bridge (docs/PLAYABLES.md, Б.6). `show*` return nothing: the outcome is read from the
 * state events. Bridge decides whether an interstitial is shown at all (it has its own minimum
 * delay); a show that does not start is `unavailable`. Only `rewarded` earns a reward (2.2.5), and
 * it may come shortly after `closed` (AD_LATE_REWARD_MS).
 */
export class BridgeAds implements Ads {
  private busy = false;
  private readonly trace: AdTrace;
  private readonly now: () => number;

  constructor(
    private readonly bridge: BridgeLike,
    private readonly options: BridgeAdsOptions = {},
  ) {
    this.trace = options.trace ?? new AdTrace();
    this.now = options.now ?? (() => performance.now());
  }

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
    if (!supported || this.busy) {
      this.trace.write(`${kind}: not shown (${this.busy ? 'another ad runs' : 'not supported'})`);
      return 'unavailable';
    }
    this.busy = true;
    this.trace.begin(`${kind}: show (paused ${this.bridge.platform.isPaused})`);
    try {
      try {
        await this.options.beforeShow?.();
      } catch (error) {
        console.warn('[bridge] save before the ad failed', error);
      }
      const { result, closedAt } = await this.watch(kind);
      // The platform pauses the game for the ad and lifts it after; the wait for it began at the
      // close, so a late reward and the lift overlap.
      await this.untilResumed(closedAt);
      this.trace.end(`${kind}: result ${result} (paused ${this.bridge.platform.isPaused})`);
      return result;
    } finally {
      this.busy = false;
    }
  }

  private watch(kind: Kind): Promise<{ result: AdResult; closedAt: number | null }> {
    const ad = this.bridge.advertisement;
    const event =
      kind === 'interstitial' ? BRIDGE_EVENT.interstitialState : BRIDGE_EVENT.rewardedState;
    return new Promise((resolve) => {
      let opened = false;
      let rewarded = false;
      let closedAt: number | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const finish = (result: AdResult): void => {
        clearTimeout(timer);
        ad.off(event, onState);
        resolve({ result, closedAt });
      };
      const arm = (ms: number, result: AdResult, why: string): void => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          this.trace.write(`${kind}: ${why} after ${ms} ms`);
          finish(result);
        }, ms);
      };
      const onState = (state: BridgeAdState): void => {
        this.trace.write(`${kind}: state ${state}`);
        switch (state) {
          case 'loading':
            if (!opened && closedAt === null) arm(AD_LOAD_TIMEOUT_MS, 'unavailable', 'no start');
            break;
          case 'opened':
            opened = true;
            if (closedAt === null) clearTimeout(timer);
            break;
          case 'rewarded':
            rewarded = true;
            // The close has been and gone: the reward is all that was missing.
            if (closedAt !== null) finish('watched');
            else arm(AD_CLOSE_GRACE_MS, 'watched', 'no close');
            break;
          case 'closed':
            if (closedAt === null) closedAt = this.now();
            if (rewarded || (kind === 'interstitial' && opened)) finish('watched');
            else if (kind === 'interstitial') finish('unavailable');
            else arm(AD_LATE_REWARD_MS, 'closed', 'no reward');
            break;
          case 'failed':
            finish(rewarded ? 'watched' : closedAt !== null ? 'closed' : 'error');
            break;
        }
      };

      ad.on(event, onState);
      arm(AD_START_TIMEOUT_MS, 'unavailable', 'no start');
      try {
        if (kind === 'interstitial') ad.showInterstitial();
        else ad.showRewarded();
      } catch (error) {
        console.warn(`[bridge] ${kind} did not start`, error);
        this.trace.write(`${kind}: show threw`);
        finish('error');
      }
    });
  }

  private untilResumed(closedAt: number | null): Promise<void> {
    const platform = this.bridge.platform;
    if (!platform.isPaused) return Promise.resolve();
    const spent = closedAt === null ? 0 : this.now() - closedAt;
    const waitMs = Math.max(0, AD_RESUME_WAIT_MS - spent);
    if (waitMs === 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        platform.off(BRIDGE_EVENT.pauseState, onPause);
        resolve();
      };
      const onPause = (paused: boolean): void => {
        if (!paused) done();
      };
      const timer = setTimeout(done, waitMs);
      platform.on(BRIDGE_EVENT.pauseState, onPause);
    });
  }
}
