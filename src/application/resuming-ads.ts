import type { AdResult, Ads } from '../ports';
import { AdTrace } from './ad-trace';
import type { RuntimeState } from './runtime-state';

export interface ResumingAdsOptions {
  /** Resolves once the page is in view: a game in the background is not woken. */
  readonly whenPageVisible: () => Promise<void>;
  readonly trace?: AdTrace;
}

/**
 * Ads decorator (Р6a): after every ad the game runs again without a tap. The player tapped to ask
 * for the ad, so the game was running; whatever pause and mute the platform still holds from the
 * ad are let go (`RuntimeState.wakeAfterAd`), and only then the result is answered. A reward is
 * therefore granted on running scenes, never on paused ones that would drop it.
 */
export class ResumingAds implements Ads {
  private readonly trace: AdTrace;

  constructor(
    private readonly inner: Ads,
    private readonly runtime: RuntimeState,
    private readonly options: ResumingAdsOptions,
  ) {
    this.trace = options.trace ?? new AdTrace();
  }

  isRewardedSupported(): boolean {
    return this.inner.isRewardedSupported();
  }

  showInterstitial(): Promise<AdResult> {
    return this.around(() => this.inner.showInterstitial());
  }

  showRewarded(): Promise<AdResult> {
    return this.around(() => this.inner.showRewarded());
  }

  private async around(show: () => Promise<AdResult>): Promise<AdResult> {
    this.runtime.beginAd();
    try {
      return await show();
    } finally {
      await this.options.whenPageVisible();
      const held = this.runtime.current.paused;
      this.runtime.wakeAfterAd();
      this.trace.write(held ? 'game woken: platform pause was still on' : 'game woken');
    }
  }
}
