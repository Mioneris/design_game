import { describe, expect, it } from 'vitest';
import { shouldShowInterstitial } from '../src/application/ads-policy';

describe('shouldShowInterstitial', () => {
  it('shows an ad after every N-th order, never after the first with N = 2', () => {
    const shown = [1, 2, 3, 4, 5, 6].map((n) => shouldShowInterstitial(n, 2));
    expect(shown).toEqual([false, true, false, true, false, true]);
  });

  it('with N = 1 every order is followed by an ad', () => {
    expect([1, 2, 3].map((n) => shouldShowInterstitial(n, 1))).toEqual([true, true, true]);
  });

  it('0 turns it off, and a bad setting never shows an ad', () => {
    for (const every of [0, -1, 1.5, Number.NaN]) {
      expect(shouldShowInterstitial(4, every)).toBe(false);
    }
  });

  it('before any finished order there is nothing to follow', () => {
    expect(shouldShowInterstitial(0, 2)).toBe(false);
  });
});
