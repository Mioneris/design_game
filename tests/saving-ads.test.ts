import { describe, expect, it } from 'vitest';
import { SavingAds } from '../src/application/saving-ads';
import type { AdResult, Ads } from '../src/ports';

function setup(saveNow: () => Promise<void> = () => Promise.resolve()) {
  const log: string[] = [];
  const inner: Ads = {
    isRewardedSupported: () => true,
    showInterstitial: () => (log.push('ad'), Promise.resolve<AdResult>('watched')),
    showRewarded: () => (log.push('ad'), Promise.resolve<AdResult>('watched')),
  };
  const ads = new SavingAds(inner, () => (log.push('save'), saveNow()));
  return { ads, log };
}

describe('SavingAds', () => {
  it('writes the save before and after every ad', async () => {
    const { ads, log } = setup();
    expect(await ads.showRewarded()).toBe('watched');
    await ads.showInterstitial();
    expect(log).toEqual(['save', 'ad', 'save', 'save', 'ad', 'save']);
  });

  it('a save that fails does not stop the ad', async () => {
    const { ads } = setup(() => Promise.reject(new Error('disk')));
    expect(await ads.showRewarded()).toBe('watched');
  });
});
