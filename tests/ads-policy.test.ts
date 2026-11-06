import { describe, expect, it } from 'vitest';
import { shouldShowInterstitial } from '../src/application/ads-policy';

const base = { resuming: false, ordersCompleted: 3, hasNext: true };

describe('shouldShowInterstitial (Р7: before the room of a new order)', () => {
  it('asks for an ad whenever the player starts a new order after the first', () => {
    for (const ordersCompleted of [1, 2, 3, 10]) {
      expect(shouldShowInterstitial({ ...base, ordersCompleted })).toBe(true);
    }
  });

  it('has no counter of its own (S7): every start asks, Bridge decides whether it shows', () => {
    const asked = [1, 2, 3, 4, 5].map((n) =>
      shouldShowInterstitial({ ...base, ordersCompleted: n }),
    );
    expect(asked.every(Boolean)).toBe(true);
  });

  it('never before the first order: there is no tap', () => {
    expect(shouldShowInterstitial({ ...base, ordersCompleted: 0 })).toBe(false);
  });

  it('never for the order in progress, nor when the street has none left', () => {
    expect(shouldShowInterstitial({ ...base, resuming: true })).toBe(false);
    expect(shouldShowInterstitial({ ...base, hasNext: false })).toBe(false);
  });
});
