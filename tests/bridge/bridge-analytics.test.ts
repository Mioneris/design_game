import { describe, expect, it, vi } from 'vitest';
import { BridgeAnalytics, setGameVersion } from '../../src/infrastructure/bridge/bridge-analytics';
import { createOfflineBridge } from '../../src/infrastructure/bridge/offline-bridge';
import { ANALYTICS_PREFIX, DevAnalytics } from '../../src/infrastructure/dev/dev-analytics';
import { FakeBridge } from '../helpers/fake-bridge';

describe('BridgeAnalytics', () => {
  it('sends the name and a copy of the flat data through bridge.analytics.send', () => {
    const bridge = new FakeBridge();
    const data = { order_key: 'slice_1', order_index: 1, is_tutorial: true };
    new BridgeAnalytics(bridge).track('order_started', data);
    expect(bridge.sent).toEqual([['order_started', data]]);
    expect(bridge.sent[0]![1]).not.toBe(data);
  });

  it('swallows a throwing send: analytics never break the game', () => {
    const bridge = new FakeBridge();
    bridge.failAnalytics = true;
    expect(() =>
      new BridgeAnalytics(bridge).track('hub_opened', { source: 'start' }),
    ).not.toThrow();
  });

  it('swallows a rejected promise and a missing module', async () => {
    const rejected = vi.fn(() => Promise.reject(new Error('later')));
    new BridgeAnalytics({ analytics: { send: rejected } }).track('hub_opened', { source: 'back' });
    expect(rejected).toHaveBeenCalledOnce();
    const missing = new BridgeAnalytics({ analytics: undefined } as never);
    expect(() => missing.track('hub_opened', { source: 'back' })).not.toThrow();
    await Promise.resolve();
  });

  it('the offline stand-in takes events and goes nowhere', () => {
    const offline = createOfflineBridge();
    expect(() =>
      new BridgeAnalytics(offline).track('load_stage', { stage: 'ready', ms: 1 }),
    ).not.toThrow();
  });
});

describe('setGameVersion', () => {
  it('puts the version on the bridge', () => {
    const bridge = new FakeBridge();
    setGameVersion(bridge, '0.1.3');
    expect(bridge.gameVersion).toBe('0.1.3');
  });

  it('a bridge whose setter throws is left alone', () => {
    const bridge = {
      set gameVersion(_: string | null) {
        throw new Error('no');
      },
    };
    expect(() => setGameVersion(bridge as never, '0.1.3')).not.toThrow();
  });
});

describe('DevAnalytics', () => {
  it('writes each event to the console line and to the journal, and keeps it for a late reader', () => {
    const printed: string[] = [];
    const heard: string[] = [];
    const dev = new DevAnalytics((line) => printed.push(line));
    dev.track('room_cleaned', { room: 'living', tasks: 5, auto: false });
    dev.onLine((line) => heard.push(line));
    dev.track('hub_opened', { source: 'result' });
    expect(printed).toEqual([
      `${ANALYTICS_PREFIX} room_cleaned {"room":"living","tasks":5,"auto":false}`,
      `${ANALYTICS_PREFIX} hub_opened {"source":"result"}`,
    ]);
    expect(heard).toEqual([printed[1]]);
    expect(dev.lines).toEqual(printed);
  });
});
