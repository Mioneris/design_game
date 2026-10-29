import { describe, expect, it, vi } from 'vitest';
import { showAd, verdictOf } from '../src/application/ad-outcome';
import type { AdResult } from '../src/ports';

describe('verdictOf: what an ad that ended means for the game', () => {
  it('pays out only when the ad was watched to the end', () => {
    expect(verdictOf('watched')).toEqual({ rewarded: true, noticeKey: null });
    for (const result of ['closed', 'error', 'unavailable'] as const) {
      expect(verdictOf(result).rewarded, result).toBe(false);
    }
  });

  it('tells the player why there was no reward, each outcome in its own words', () => {
    const keys = (['closed', 'error', 'unavailable'] as const).map((r) => verdictOf(r).noticeKey);
    expect(keys).toEqual(['ad.closed', 'ad.error', 'ad.unavailable']);
  });
});

describe('showAd', () => {
  it('passes on how the ad ended', async () => {
    for (const result of ['watched', 'closed', 'error', 'unavailable'] as const) {
      expect(await showAd(() => Promise.resolve<AdResult>(result))).toBe(result);
    }
  });

  it('a port that rejects or throws is an error, never an exception in the game', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await showAd(() => Promise.reject(new Error('sdk down')))).toBe('error');
    expect(
      await showAd(() => {
        throw new Error('sdk gone');
      }),
    ).toBe('error');
    quiet.mockRestore();
  });
});
