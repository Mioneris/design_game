import type { AdResult, Ads } from '../ports';

/**
 * Ads decorator: the save is written before an ad (the page may not come back from it) and after
 * it. A save that fails does not stop the ad.
 */
export class SavingAds implements Ads {
  constructor(
    private readonly inner: Ads,
    private readonly saveNow: () => Promise<void>,
  ) {}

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
    await this.saveNow().catch(() => undefined);
    try {
      return await show();
    } finally {
      await this.saveNow().catch(() => undefined);
    }
  }
}
