import type { BridgeLike } from './bridge-like';

/**
 * Stand-in for a Bridge that did not start: the game plays on without the platform. Sound is on,
 * there is no language, ads are unavailable, and the save lives in memory only (nothing is written
 * to the browser: release builds do not touch Web Storage). Analytics go nowhere.
 */
export function createOfflineBridge(): BridgeLike {
  const stored = new Map<string, unknown>();
  return {
    platform: {
      language: '',
      isAudioEnabled: true,
      isPaused: false,
      sendMessage: () => Promise.resolve(),
      on: () => undefined,
      off: () => undefined,
    },
    storage: {
      get: (keys) => Promise.resolve(keys.map((key) => stored.get(key) ?? null)),
      set: (keys, values) => {
        keys.forEach((key, i) => stored.set(key, values[i]));
        return Promise.resolve();
      },
      delete: (keys) => {
        keys.forEach((key) => stored.delete(key));
        return Promise.resolve();
      },
    },
    advertisement: {
      isInterstitialSupported: false,
      isRewardedSupported: false,
      showInterstitial: () => undefined,
      showRewarded: () => undefined,
      on: () => undefined,
      off: () => undefined,
    },
    analytics: {
      send: () => undefined,
    },
    gameVersion: null,
  };
}
