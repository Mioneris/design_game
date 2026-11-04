import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdTrace } from '../../src/application/ad-trace';
import { verdictOf } from '../../src/application/ad-outcome';
import { ResumingAds } from '../../src/application/resuming-ads';
import { RuntimeState } from '../../src/application/runtime-state';
import { AD_LATE_REWARD_MS, BridgeAds } from '../../src/infrastructure/bridge/bridge-ads';
import { BRIDGE_EVENT, type BridgeAdState } from '../../src/infrastructure/bridge/bridge-like';
import { BridgePlatform } from '../../src/infrastructure/bridge/bridge-platform';
import type { SaveStore } from '../../src/ports';
import { FakeBridge } from '../helpers/fake-bridge';

// Р6a: after a rewarded ad the game runs again and grants the reward with no tap, whatever order
// the states come in and however late the platform lifts its pause.

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const store: SaveStore = {
  load: () => Promise.resolve(null),
  save: () => Promise.resolve(),
  clear: () => Promise.resolve(),
};

/**
 * The game over a Bridge double that pauses as Bridge 2.4.0 does: on `opened`, and again on a
 * `rewarded` after `closed`; the platform's own lift of the pause comes `liftMs` after the close
 * (null: never, as when the focus does not come back to the window).
 */
function game(states: BridgeAdState[], liftMs: number | null, gapMs = 1000) {
  const bridge = new FakeBridge();
  const setPaused = (paused: boolean): void => {
    if (bridge.isPaused === paused) return;
    bridge.isPaused = paused;
    bridge.emit(BRIDGE_EVENT.pauseState, paused);
  };
  const setAudio = (on: boolean): void => {
    bridge.isAudioEnabled = on;
    bridge.emit(BRIDGE_EVENT.audioState, on);
  };
  bridge.onShowRewarded = () => {
    let at = 0;
    for (const state of states) {
      at += state === 'opened' ? 100 : gapMs;
      setTimeout(() => {
        if (state === 'opened' || state === 'rewarded') {
          setPaused(true);
          setAudio(false);
        }
        bridge.emit(BRIDGE_EVENT.rewardedState, state);
        if (state === 'closed' && liftMs !== null) {
          setTimeout(() => {
            setPaused(false);
            setAudio(true);
          }, liftMs);
        }
      }, at);
    }
  };
  const platform = new BridgePlatform(bridge, store);
  const runtime = new RuntimeState(platform);
  const lines: string[] = [];
  const trace = new AdTrace(
    () => Date.now(),
    (line) => lines.push(line),
  );
  const ads = new ResumingAds(new BridgeAds(bridge, { trace }), runtime, {
    whenPageVisible: () => Promise.resolve(),
    trace,
  });
  const woken = vi.fn();
  runtime.onWake(woken);
  // What the scene does with the answer: the reward is granted, with no input, the moment it comes.
  const granted: { at: number; paused: boolean }[] = [];
  const started = Date.now();
  const shown = ads.showRewarded().then((result) => {
    if (verdictOf(result).rewarded)
      granted.push({ at: Date.now() - started, paused: runtime.current.paused });
    return result;
  });
  return { bridge, runtime, shown, granted, woken, lines };
}

describe('rewarded ad over Bridge: the reward and the resume (Р6a)', () => {
  it('rewarded → closed: the reward, on a running game', async () => {
    const g = game(['opened', 'rewarded', 'closed'], 0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await g.shown).toBe('watched');
    expect(g.granted).toHaveLength(1);
    expect(g.granted[0]!.paused).toBe(false);
    expect(g.granted[0]!.at).toBeLessThanOrEqual(2101);
    expect(g.runtime.current).toMatchObject({ paused: false, audioEnabled: true });
  });

  it('closed → rewarded within the window: the reward, though Bridge paused again', async () => {
    const g = game(['opened', 'closed', 'rewarded'], null);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await g.shown).toBe('watched');
    expect(g.bridge.isPaused).toBe(true);
    expect(g.granted).toEqual([{ at: 2100, paused: false }]);
    expect(g.runtime.current).toMatchObject({ paused: false, audioEnabled: true });
    expect(g.woken).toHaveBeenCalledTimes(1);
  });

  it('closed with no rewarded: no reward once the window is over, and the game runs', async () => {
    const g = game(['opened', 'closed'], null);
    await vi.advanceTimersByTimeAsync(1100 + AD_LATE_REWARD_MS + 100);
    expect(await g.shown).toBe('closed');
    expect(g.granted).toEqual([]);
    expect(g.runtime.current.paused).toBe(false);
  });

  it('rewarded → failed: the reward stands', async () => {
    const g = game(['opened', 'rewarded', 'failed'], null);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await g.shown).toBe('watched');
    expect(g.granted).toHaveLength(1);
  });

  for (const liftMs of [1000, 2000, 3000]) {
    it(`the platform lifts its pause ${liftMs} ms late: the reward comes without input, on a running game`, async () => {
      const g = game(['opened', 'rewarded', 'closed'], liftMs);
      await vi.advanceTimersByTimeAsync(10000);
      expect(await g.shown).toBe('watched');
      expect(g.granted).toHaveLength(1);
      expect(g.granted[0]!.paused).toBe(false);
      // At most the resume wait (1 s) after the close at 2100 ms, never the platform's 2–3 s.
      expect(g.granted[0]!.at).toBeLessThanOrEqual(2100 + 1000);
      expect(g.runtime.current).toMatchObject({ paused: false, audioEnabled: true });
    });
  }

  it('closed early, rewarded late, pause lifted later still: one reward, no tap', async () => {
    const g = game(['opened', 'closed', 'rewarded'], 3000, 1500);
    await vi.advanceTimersByTimeAsync(10000);
    expect(await g.shown).toBe('watched');
    expect(g.granted).toEqual([{ at: 3100, paused: false }]);
    // The platform's late lift changes nothing more.
    expect(g.runtime.current.paused).toBe(false);
  });

  it('a later pause of the platform pauses the game as usual', async () => {
    const g = game(['opened', 'closed', 'rewarded'], null);
    await vi.advanceTimersByTimeAsync(5000);
    await g.shown;
    g.bridge.isPaused = false;
    g.bridge.emit(BRIDGE_EVENT.pauseState, false);
    g.bridge.isPaused = true;
    g.bridge.emit(BRIDGE_EVENT.pauseState, true);
    expect(g.runtime.current.paused).toBe(true);
  });

  it('the journal tells the whole story', async () => {
    const g = game(['opened', 'closed', 'rewarded'], null);
    await vi.advanceTimersByTimeAsync(5000);
    await g.shown;
    const story = g.lines.map((line) => line.replace(/^\[bridge-ads\] \d+ ms( \+\d+)? /, ''));
    expect(story).toEqual([
      'rewarded: show (paused false)',
      'rewarded: state opened',
      'rewarded: state closed',
      'rewarded: state rewarded',
      'rewarded: result watched (paused true)',
      'game woken: platform pause was still on',
    ]);
  });
});

describe('ResumingAds', () => {
  it('waits for the page to be in view before it wakes the game', async () => {
    vi.useRealTimers();
    const platform = new BridgePlatform(new FakeBridge(), store);
    const runtime = new RuntimeState(platform);
    let show!: () => void;
    const visible = new Promise<void>((resolve) => (show = resolve));
    const woken = vi.fn();
    runtime.onWake(woken);
    const ads = new ResumingAds(
      {
        isRewardedSupported: () => true,
        showInterstitial: () => Promise.resolve('watched'),
        showRewarded: () => Promise.resolve('watched'),
      },
      runtime,
      { whenPageVisible: () => visible, trace: new AdTrace(undefined, () => undefined) },
    );
    const shown = ads.showInterstitial();
    await Promise.resolve();
    await Promise.resolve();
    expect(woken).not.toHaveBeenCalled();
    show();
    expect(await shown).toBe('watched');
    expect(woken).toHaveBeenCalledTimes(1);
  });

  it('a show that throws still wakes the game and passes the error on', async () => {
    vi.useRealTimers();
    const runtime = new RuntimeState(new BridgePlatform(new FakeBridge(), store));
    const woken = vi.fn();
    runtime.onWake(woken);
    const ads = new ResumingAds(
      {
        isRewardedSupported: () => true,
        showInterstitial: () => Promise.reject(new Error('boom')),
        showRewarded: () => Promise.reject(new Error('boom')),
      },
      runtime,
      { whenPageVisible: () => Promise.resolve(), trace: new AdTrace(undefined, () => undefined) },
    );
    await expect(ads.showRewarded()).rejects.toThrow('boom');
    expect(woken).toHaveBeenCalledTimes(1);
  });

  it('puts the platform sound back as it was before the ad: a muted platform stays muted', async () => {
    vi.useRealTimers();
    const bridge = new FakeBridge();
    bridge.isAudioEnabled = false;
    const runtime = new RuntimeState(new BridgePlatform(bridge, store));
    const ads = new ResumingAds(
      {
        isRewardedSupported: () => true,
        showInterstitial: () => Promise.resolve('watched'),
        showRewarded: () => Promise.resolve('watched'),
      },
      runtime,
      { whenPageVisible: () => Promise.resolve(), trace: new AdTrace(undefined, () => undefined) },
    );
    await ads.showInterstitial();
    expect(runtime.current.audioEnabled).toBe(false);
  });
});
