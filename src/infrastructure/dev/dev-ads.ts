import { AdTrace } from '../../application/ad-trace';
import type { AdResult, Ads } from '../../ports';

const SIMULATED_AD_MS = 800;

/**
 * Ads stand-in: resolves after a short delay with the result picked in the dev panel (watched,
 * closed, error, unavailable).
 */
export class DevAds implements Ads {
  nextResult: AdResult = 'watched';
  /** How long the simulated ad runs: a longer one shows the game waiting behind it. */
  delayMs = SIMULATED_AD_MS;
  /** What `isRewardedSupported` answers: switch it off to see the game without reward buttons. */
  rewardedSupported = true;

  constructor(private readonly trace: AdTrace = new AdTrace()) {}

  isRewardedSupported(): boolean {
    return this.rewardedSupported;
  }

  showInterstitial(): Promise<AdResult> {
    return this.simulate('interstitial');
  }

  showRewarded(): Promise<AdResult> {
    return this.simulate('rewarded');
  }

  private simulate(kind: string): Promise<AdResult> {
    const result = this.nextResult;
    this.trace.begin(`${kind}: show (dev, ${this.delayMs} ms)`);
    return new Promise((resolve) =>
      setTimeout(() => {
        this.trace.end(`${kind}: result ${result}`);
        resolve(result);
      }, this.delayMs),
    );
  }
}
