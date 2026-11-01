import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectBridge } from '../../src/infrastructure/bridge/connect-bridge';
import type { BridgeRuntime } from '../../src/infrastructure/bridge/bridge-like';
import { BridgePlatform } from '../../src/infrastructure/bridge/bridge-platform';
import { BridgeAds } from '../../src/infrastructure/bridge/bridge-ads';
import { BridgeSaveStore } from '../../src/infrastructure/bridge/bridge-save-store';
import { FakeBridge } from '../helpers/fake-bridge';

function runtimeOf(bridge: FakeBridge, initialize: () => Promise<void>): BridgeRuntime {
  return Object.assign(bridge, { initialize });
}

describe('connectBridge', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => vi.useRealTimers());

  it('initializes the Bridge and hands it on', async () => {
    const initialize = vi.fn(() => Promise.resolve());
    const bridge = runtimeOf(new FakeBridge(), initialize);
    expect(await connectBridge(() => bridge)).toBe(bridge);
    expect(initialize).toHaveBeenCalledTimes(1);
  });

  it('a failed initialization starts the game offline: sound on, no language, no ads, memory save', async () => {
    const offline = await connectBridge(() =>
      runtimeOf(new FakeBridge(), () => Promise.reject(new Error('config'))),
    );
    const store = new BridgeSaveStore(offline, { isLeaving: () => true, onLeave: () => () => {} });
    const platform = new BridgePlatform(offline, store);
    const ads = new BridgeAds(offline);
    expect(platform.isAudioEnabled()).toBe(true);
    expect(platform.getLanguage()).toBeNull();
    expect(ads.isRewardedSupported()).toBe(false);
    expect(await ads.showInterstitial()).toBe('unavailable');
    expect(await store.load()).toBeNull();
    await store.save('x');
    expect(await store.load()).toBe('x');
    expect(() => platform.gameReady()).not.toThrow();
  });

  it('a missing global (the script did not load) is the same offline start', async () => {
    const offline = await connectBridge(() => {
      throw new TypeError('bridge is undefined');
    });
    expect(offline.platform.isAudioEnabled).toBe(true);
  });

  it('a Bridge that never answers is given up on after the timeout', async () => {
    const pending = connectBridge(
      () => runtimeOf(new FakeBridge(), () => new Promise(() => {})),
      500,
    );
    await vi.advanceTimersByTimeAsync(500);
    const offline = await pending;
    expect(offline.advertisement.isRewardedSupported).toBe(false);
  });

  it('a quick Bridge leaves no timer behind', async () => {
    await connectBridge(() => runtimeOf(new FakeBridge(), () => Promise.resolve()));
    expect(vi.getTimerCount()).toBe(0);
  });
});
