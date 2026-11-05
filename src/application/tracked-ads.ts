import type { AdResult, Ads } from '../ports';
import type { IdleReason } from './active-clock';
import type { AdPlacement } from './progress-tracker';

/** A rewarded ad is asked for at one of these places. */
export type RewardedPlacement = Exclude<AdPlacement, 'interstitial'>;

/** The ads as the scenes see them: a rewarded ad says where it was asked for (Р6c). */
export interface GameAds {
  isRewardedSupported(): boolean;
  showInterstitial(): Promise<AdResult>;
  showRewarded(placement: RewardedPlacement): Promise<AdResult>;
}

export interface TrackedAdsDeps {
  /** Ads time is not play time: the clock stops for it (`ActiveClock.set('ad', …)`). */
  readonly idle: (reason: IdleReason, on: boolean) => void;
  /** The place and the outcome of every ad (`ProgressTracker.adFinished`). */
  readonly finished: (placement: AdPlacement, result: AdResult) => void;
}

/**
 * Ads decorator (Р6c), the outermost one: the play clock stops while an ad runs, and every ad
 * reports where it was shown and how it ended. The scenes only name the place.
 */
export class TrackedAds implements GameAds {
  constructor(
    private readonly inner: Ads,
    private readonly deps: TrackedAdsDeps,
  ) {}

  isRewardedSupported(): boolean {
    return this.inner.isRewardedSupported();
  }

  showInterstitial(): Promise<AdResult> {
    return this.around('interstitial', () => this.inner.showInterstitial());
  }

  showRewarded(placement: RewardedPlacement): Promise<AdResult> {
    return this.around(placement, () => this.inner.showRewarded());
  }

  private async around(placement: AdPlacement, show: () => Promise<AdResult>): Promise<AdResult> {
    this.deps.idle('ad', true);
    let result: AdResult = 'error';
    try {
      result = await show();
      return result;
    } finally {
      this.deps.idle('ad', false);
      this.deps.finished(placement, result);
    }
  }
}
