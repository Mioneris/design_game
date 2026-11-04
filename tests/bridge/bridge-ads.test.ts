import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdResult } from '../../src/ports';
import {
  AD_CLOSE_GRACE_MS,
  AD_LATE_REWARD_MS,
  AD_LOAD_TIMEOUT_MS,
  AD_RESUME_WAIT_MS,
  AD_START_TIMEOUT_MS,
  BridgeAds,
} from '../../src/infrastructure/bridge/bridge-ads';
import { AdTrace } from '../../src/application/ad-trace';
import { BRIDGE_EVENT } from '../../src/infrastructure/bridge/bridge-like';
import { FakeBridge } from '../helpers/fake-bridge';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Runs `show` and lets the fake clock run until it settles. */
async function settle(promise: Promise<AdResult>, ms = 100): Promise<AdResult> {
  await vi.advanceTimersByTimeAsync(ms);
  return promise;
}

describe('BridgeAds: interstitial', () => {
  it('opened then closed is watched', async () => {
    const bridge = new FakeBridge();
    bridge.onShowInterstitial = bridge.interstitial('loading', 'opened', 'closed');
    const ads = new BridgeAds(bridge);
    expect(await settle(ads.showInterstitial())).toBe('watched');
    expect(bridge.shown).toEqual(['interstitial']);
  });

  it('failed is an error', async () => {
    const bridge = new FakeBridge();
    bridge.onShowInterstitial = bridge.interstitial('loading', 'failed');
    expect(await settle(new BridgeAds(bridge).showInterstitial())).toBe('error');
  });

  it('a platform without interstitials is unavailable, and nothing is called', async () => {
    const bridge = new FakeBridge();
    bridge.isInterstitialSupported = false;
    expect(await new BridgeAds(bridge).showInterstitial()).toBe('unavailable');
    expect(bridge.shown).toEqual([]);
  });

  it('Bridge declining to show (nothing happens) is unavailable after the start timeout', async () => {
    const bridge = new FakeBridge();
    const ads = new BridgeAds(bridge);
    expect(await settle(ads.showInterstitial(), AD_START_TIMEOUT_MS)).toBe('unavailable');
    expect(bridge.listenerCount(BRIDGE_EVENT.interstitialState)).toBe(0);
  });

  it('closed without ever opening is unavailable', async () => {
    const bridge = new FakeBridge();
    bridge.onShowInterstitial = bridge.interstitial('closed');
    expect(await settle(new BridgeAds(bridge).showInterstitial())).toBe('unavailable');
  });

  it('a slow load gets its longer allowance, then gives up', async () => {
    const bridge = new FakeBridge();
    bridge.onShowInterstitial = bridge.interstitial('loading');
    const ads = new BridgeAds(bridge);
    const shown = ads.showInterstitial();
    await vi.advanceTimersByTimeAsync(AD_START_TIMEOUT_MS + 1000);
    let done = false;
    void shown.then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    expect(await settle(shown, AD_LOAD_TIMEOUT_MS)).toBe('unavailable');
  });

  it('a playing ad is waited for as long as it plays', async () => {
    const bridge = new FakeBridge();
    bridge.onShowInterstitial = bridge.interstitial('loading', 'opened');
    const shown = new BridgeAds(bridge).showInterstitial();
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    bridge.emit(BRIDGE_EVENT.interstitialState, 'closed');
    expect(await shown).toBe('watched');
  });

  it('a show that throws is an error', async () => {
    const bridge = new FakeBridge();
    bridge.onShowInterstitial = () => {
      throw new Error('boom');
    };
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await new BridgeAds(bridge).showInterstitial()).toBe('error');
  });
});

describe('BridgeAds: rewarded', () => {
  it('rewarded then closed is watched: the only way to a reward', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = bridge.rewarded('loading', 'opened', 'rewarded', 'closed');
    expect(await settle(new BridgeAds(bridge).showRewarded())).toBe('watched');
  });

  it('closed with no reward is closed once the late-reward window is over', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = bridge.rewarded('loading', 'opened', 'closed');
    const shown = new BridgeAds(bridge).showRewarded();
    let answer: AdResult | null = null;
    void shown.then((result) => (answer = result));
    // closed comes at 30 ms; the window runs from there.
    await vi.advanceTimersByTimeAsync(30 + AD_LATE_REWARD_MS - 1);
    expect(answer).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toBe('closed');
    expect(bridge.listenerCount(BRIDGE_EVENT.rewardedState)).toBe(0);
  });

  it('closed, then rewarded within the window, is watched (Playgama sends them in either order)', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = bridge.rewarded('loading', 'opened', 'closed');
    const shown = new BridgeAds(bridge).showRewarded();
    await vi.advanceTimersByTimeAsync(30 + AD_LATE_REWARD_MS - 100);
    bridge.emit(BRIDGE_EVENT.rewardedState, 'rewarded');
    expect(await shown).toBe('watched');
  });

  it('a reward later than the window earns nothing', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = bridge.rewarded('loading', 'opened', 'closed');
    const shown = new BridgeAds(bridge).showRewarded();
    await vi.advanceTimersByTimeAsync(30 + AD_LATE_REWARD_MS);
    bridge.emit(BRIDGE_EVENT.rewardedState, 'rewarded');
    expect(await shown).toBe('closed');
  });

  it('failed after rewarded keeps the reward', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = bridge.rewarded('loading', 'opened', 'rewarded', 'failed');
    expect(await settle(new BridgeAds(bridge).showRewarded())).toBe('watched');
  });

  it('failed after closed, with no reward, is closed', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = bridge.rewarded('loading', 'opened', 'closed', 'failed');
    expect(await settle(new BridgeAds(bridge).showRewarded())).toBe('closed');
  });

  it('the journal has every state with its time, then the result', async () => {
    let clock = 1000;
    const lines: string[] = [];
    const trace = new AdTrace(
      () => clock,
      (line) => lines.push(line),
    );
    const bridge = new FakeBridge();
    bridge.onShowRewarded = () => {
      clock = 1100;
      bridge.emit(BRIDGE_EVENT.rewardedState, 'opened');
      clock = 6100;
      bridge.emit(BRIDGE_EVENT.rewardedState, 'closed');
      clock = 6400;
      bridge.emit(BRIDGE_EVENT.rewardedState, 'rewarded');
    };
    expect(await settle(new BridgeAds(bridge, { trace, now: () => clock }).showRewarded())).toBe(
      'watched',
    );
    expect(lines).toEqual([
      '[bridge-ads] 1000 ms +0 rewarded: show (paused false)',
      '[bridge-ads] 1100 ms +100 rewarded: state opened',
      '[bridge-ads] 6100 ms +5100 rewarded: state closed',
      '[bridge-ads] 6400 ms +5400 rewarded: state rewarded',
      '[bridge-ads] 6400 ms +5400 rewarded: result watched (paused false)',
    ]);
  });

  it('failed is an error', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = bridge.rewarded('loading', 'failed');
    expect(await settle(new BridgeAds(bridge).showRewarded())).toBe('error');
  });

  it('failed after opening, with no reward, is an error', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = bridge.rewarded('loading', 'opened', 'failed');
    expect(await settle(new BridgeAds(bridge).showRewarded())).toBe('error');
  });

  it('a reward whose closing never comes still stands after the grace time', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = bridge.rewarded('loading', 'opened', 'rewarded');
    expect(await settle(new BridgeAds(bridge).showRewarded(), AD_CLOSE_GRACE_MS + 100)).toBe(
      'watched',
    );
  });

  it('no rewarded support is unavailable, and nothing is called', async () => {
    const bridge = new FakeBridge();
    bridge.isRewardedSupported = false;
    const ads = new BridgeAds(bridge);
    expect(ads.isRewardedSupported()).toBe(false);
    expect(await ads.showRewarded()).toBe('unavailable');
    expect(bridge.shown).toEqual([]);
  });

  it('reports support as the platform says', () => {
    expect(new BridgeAds(new FakeBridge()).isRewardedSupported()).toBe(true);
  });
});

describe('BridgeAds: around the ad', () => {
  it('waits for the platform pause to lift before it answers, so scenes are running again', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = () => {
      bridge.isPaused = true;
      bridge.rewarded('loading', 'opened', 'rewarded', 'closed')();
    };
    const shown = new BridgeAds(bridge).showRewarded();
    let answered = false;
    void shown.then(() => (answered = true));
    await vi.advanceTimersByTimeAsync(100);
    expect(answered).toBe(false);
    bridge.isPaused = false;
    bridge.emit(BRIDGE_EVENT.pauseState, false);
    expect(await shown).toBe('watched');
    expect(bridge.listenerCount(BRIDGE_EVENT.pauseState)).toBe(0);
  });

  it('the wait for the lift counts from the close: a late reward has used it up', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = () => {
      bridge.isPaused = true;
      bridge.rewarded('loading', 'opened', 'closed')();
    };
    const shown = new BridgeAds(bridge).showRewarded();
    await vi.advanceTimersByTimeAsync(30 + AD_RESUME_WAIT_MS + 500);
    bridge.emit(BRIDGE_EVENT.rewardedState, 'rewarded');
    expect(await shown).toBe('watched');
    expect(bridge.isPaused).toBe(true);
  });

  it('a pause that never lifts does not hold the game for ever', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = () => {
      bridge.isPaused = true;
      bridge.rewarded('loading', 'opened', 'rewarded', 'closed')();
    };
    expect(await settle(new BridgeAds(bridge).showRewarded(), 100 + AD_RESUME_WAIT_MS)).toBe(
      'watched',
    );
  });

  it('writes the save before the ad, and an ad goes on if that fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bridge = new FakeBridge();
    bridge.onShowInterstitial = bridge.interstitial('loading', 'opened', 'closed');
    const order: string[] = [];
    const ads = new BridgeAds(bridge, {
      beforeShow: () => {
        order.push('save');
        return Promise.reject(new Error('disk'));
      },
    });
    const shown = ads.showInterstitial();
    await vi.advanceTimersByTimeAsync(100);
    expect(await shown).toBe('watched');
    expect(order).toEqual(['save']);
  });

  it('a second ad while one runs is unavailable, not a second show', async () => {
    const bridge = new FakeBridge();
    bridge.onShowRewarded = bridge.rewarded('loading', 'opened', 'rewarded', 'closed');
    const ads = new BridgeAds(bridge);
    const first = ads.showRewarded();
    expect(await ads.showRewarded()).toBe('unavailable');
    expect(await settle(first)).toBe('watched');
    expect(bridge.shown).toEqual(['rewarded']);
    bridge.onShowRewarded = bridge.rewarded('loading', 'opened', 'rewarded', 'closed');
    expect(await settle(ads.showRewarded())).toBe('watched');
  });
});
