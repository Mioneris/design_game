import type { AdResult, Ads } from '../../ports';

const SIMULATED_AD_MS = 800;

/** Ads stand-in: resolves after a short delay with the result picked in the dev panel. */
export class DevAds implements Ads {
  nextResult: AdResult = 'watched';

  showInterstitial(): Promise<AdResult> {
    return this.simulate('interstitial');
  }

  showRewarded(): Promise<AdResult> {
    return this.simulate('rewarded');
  }

  private simulate(kind: string): Promise<AdResult> {
    const result = this.nextResult;
    console.info(`[DevAds] ${kind} -> ${result}`);
    return new Promise((resolve) => setTimeout(() => resolve(result), SIMULATED_AD_MS));
  }
}
