/** Ad result: watched to the end, closed by the player, or failed to show. */
export type AdResult = 'watched' | 'closed' | 'error';

export interface Ads {
  showInterstitial(): Promise<AdResult>;
  showRewarded(): Promise<AdResult>;
}
