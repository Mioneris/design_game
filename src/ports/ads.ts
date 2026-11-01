/**
 * How an ad ended: watched to the end, closed by the player, failed to show, or there was none to
 * show (no fill, ads off). Only `watched` earns a reward; the rest cost the player nothing.
 */
export type AdResult = 'watched' | 'closed' | 'error' | 'unavailable';

export interface Ads {
  /** Whether the platform can show rewarded ads at all; the reward buttons are hidden when not. */
  isRewardedSupported(): boolean;
  showInterstitial(): Promise<AdResult>;
  showRewarded(): Promise<AdResult>;
}
