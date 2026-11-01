import type { AdResult, Ads } from '../ports';
import type { AudioService } from './audio';

/** Ads decorator: the sound of the game is off for as long as an ad plays. */
export class SilencedAds implements Ads {
  constructor(
    private readonly inner: Ads,
    private readonly audio: AudioService,
  ) {}

  isRewardedSupported(): boolean {
    return this.inner.isRewardedSupported();
  }

  showInterstitial(): Promise<AdResult> {
    return this.silence(() => this.inner.showInterstitial());
  }

  showRewarded(): Promise<AdResult> {
    return this.silence(() => this.inner.showRewarded());
  }

  private async silence(show: () => Promise<AdResult>): Promise<AdResult> {
    this.audio.setSilenced(true);
    try {
      return await show();
    } finally {
      this.audio.setSilenced(false);
    }
  }
}
