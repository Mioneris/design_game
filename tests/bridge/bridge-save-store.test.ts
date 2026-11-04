import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BRIDGE_SAVE_KEY,
  BridgeSaveStore,
  SAVE_MIN_INTERVAL_MS,
  type PageLifecycle,
} from '../../src/infrastructure/bridge/bridge-save-store';
import { BridgeReloadLedger } from '../../src/infrastructure/bridge/bridge-reload-ledger';
import { FakeBridge } from '../helpers/fake-bridge';

class FakeLifecycle implements PageLifecycle {
  leaving = false;
  private listeners = new Set<() => void>();
  isLeaving = (): boolean => this.leaving;
  onLeave(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  leave(): void {
    this.leaving = true;
    this.listeners.forEach((l) => l());
  }
}

const SAVE = JSON.stringify({ version: 8, coins: 12 });

describe('BridgeSaveStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup() {
    const bridge = new FakeBridge();
    const lifecycle = new FakeLifecycle();
    return { bridge, lifecycle, store: new BridgeSaveStore(bridge, lifecycle) };
  }

  describe('load', () => {
    it('reads the one key in one call and returns the string untouched', async () => {
      const { bridge, store } = setup();
      bridge.stored.set(BRIDGE_SAVE_KEY, SAVE);
      expect(await store.load()).toBe(SAVE);
      expect(bridge.getCalls).toBe(1);
    });

    it('accepts the answer as a list and as an object by key', async () => {
      const { bridge, store } = setup();
      bridge.stored.set(BRIDGE_SAVE_KEY, SAVE);
      bridge.getShape = 'object';
      expect(await store.load()).toBe(SAVE);
    });

    it('a missing key is a new player, not an error', async () => {
      expect(await setup().store.load()).toBeNull();
    });

    it('a platform that refuses is an error the game turns into a clean save and a note', async () => {
      const { bridge, store } = setup();
      bridge.failStorage = 'get';
      await expect(store.load()).rejects.toThrow('Save load failed');
    });
  });

  describe('save', () => {
    it('the first write goes out at once and round-trips the same string', async () => {
      const { bridge, store } = setup();
      await store.save(SAVE);
      expect(bridge.setCalls).toEqual([[[BRIDGE_SAVE_KEY], [SAVE]]]);
      expect(await store.load()).toBe(SAVE);
    });

    it('a burst becomes one write of the latest save, and every caller hears back', async () => {
      const { bridge, store } = setup();
      await store.save('1');
      const second = store.save('2');
      const third = store.save('3');
      expect(bridge.setCalls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(SAVE_MIN_INTERVAL_MS);
      await Promise.all([second, third]);
      expect(bridge.setCalls.map(([, values]) => values[0])).toEqual(['1', '3']);
    });

    it('small changes are written once per interval, not every few seconds', async () => {
      const { bridge, store } = setup();
      await store.save('0');
      expect(SAVE_MIN_INTERVAL_MS).toBe(15_000);
      // A save every 2 s for a minute: the platform sees the first one and then one per interval.
      for (let t = 2; t <= 60; t += 2) {
        void store.save(String(t));
        await vi.advanceTimersByTimeAsync(2000);
      }
      const writes = bridge.setCalls.length;
      expect(writes).toBeLessThanOrEqual(1 + Math.ceil(60_000 / SAVE_MIN_INTERVAL_MS));
      expect(writes).toBeGreaterThan(1);
      expect(bridge.stored.get(BRIDGE_SAVE_KEY)).toBe('60');
    });

    it('holds a small change back until the interval is over', async () => {
      const { bridge, store } = setup();
      await store.save('1');
      const waiting = store.save('2', 'lazy');
      await vi.advanceTimersByTimeAsync(SAVE_MIN_INTERVAL_MS - 1);
      expect(bridge.setCalls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      await waiting;
      expect(bridge.setCalls).toHaveLength(2);
    });

    it('a key moment is written at once, inside the interval, and takes the held change with it', async () => {
      const { bridge, store } = setup();
      await store.save('1');
      const held = store.save('2', 'lazy');
      await store.save('3', 'now');
      await held;
      expect(bridge.setCalls.map(([, values]) => values[0])).toEqual(['1', '3']);
      // The timer of the held change is gone: nothing is written again later.
      await vi.advanceTimersByTimeAsync(SAVE_MIN_INTERVAL_MS * 2);
      expect(bridge.setCalls).toHaveLength(2);
    });

    it('after a key moment the small changes wait for a full interval again', async () => {
      const { bridge, store } = setup();
      await store.save('1', 'now');
      const waiting = store.save('2');
      await vi.advanceTimersByTimeAsync(SAVE_MIN_INTERVAL_MS - 1);
      expect(bridge.setCalls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      await waiting;
      expect(bridge.setCalls).toHaveLength(2);
    });

    it('flush() writes what waits, now', async () => {
      const { bridge, store } = setup();
      await store.save('1');
      const waiting = store.save('2');
      await store.flush();
      await waiting;
      expect(bridge.stored.get(BRIDGE_SAVE_KEY)).toBe('2');
      await vi.advanceTimersByTimeAsync(SAVE_MIN_INTERVAL_MS * 2);
      expect(bridge.setCalls).toHaveLength(2);
    });

    it('flush() with nothing waiting does nothing', async () => {
      const { bridge, store } = setup();
      await store.flush();
      expect(bridge.setCalls).toHaveLength(0);
    });

    it('a page that is leaving is never made to wait', async () => {
      const { bridge, lifecycle, store } = setup();
      await store.save('1');
      lifecycle.leaving = true;
      await store.save('2');
      expect(bridge.setCalls).toHaveLength(2);
    });

    it('the page going away writes what waits', async () => {
      const { bridge, lifecycle, store } = setup();
      await store.save('1');
      const waiting = store.save('2');
      lifecycle.leave();
      await waiting;
      expect(bridge.stored.get(BRIDGE_SAVE_KEY)).toBe('2');
    });

    it('a failed write reaches the caller as an error, and the next write still goes', async () => {
      const { bridge, store } = setup();
      bridge.failStorage = 'set';
      await expect(store.save('1')).rejects.toThrow('Save write failed');
      bridge.failStorage = null;
      await vi.advanceTimersByTimeAsync(SAVE_MIN_INTERVAL_MS);
      await store.save('2');
      expect(bridge.stored.get(BRIDGE_SAVE_KEY)).toBe('2');
    });

    it('a failed flush rejects', async () => {
      const { bridge, store } = setup();
      await store.save('1');
      bridge.failStorage = 'set';
      const waiting = store.save('2');
      const settled = expect(waiting).rejects.toThrow();
      await expect(store.flush()).rejects.toThrow('Save write failed');
      await settled;
    });
  });

  describe('clear', () => {
    it('deletes the key and drops a write that was waiting', async () => {
      const { bridge, store } = setup();
      await store.save('1');
      const waiting = store.save('2');
      await store.clear();
      await waiting;
      await vi.advanceTimersByTimeAsync(SAVE_MIN_INTERVAL_MS * 2);
      expect(bridge.stored.has(BRIDGE_SAVE_KEY)).toBe(false);
      expect(bridge.setCalls).toHaveLength(1);
    });

    it('a refusing platform is an error', async () => {
      const { bridge, store } = setup();
      bridge.failStorage = 'delete';
      await expect(store.clear()).rejects.toThrow('Save clear failed');
    });
  });
});

describe('BridgeReloadLedger', () => {
  it('keeps its numbers under its own key, apart from the save', async () => {
    const bridge = new FakeBridge();
    const ledger = new BridgeReloadLedger(bridge);
    expect(await ledger.read()).toEqual([]);
    await ledger.write([1, 2]);
    expect(await ledger.read()).toEqual([1, 2]);
    expect(bridge.stored.has(BRIDGE_SAVE_KEY)).toBe(false);
  });

  it('garbage is no history', async () => {
    const bridge = new FakeBridge();
    bridge.stored.set('room-flip.reloads', 'not json');
    expect(await new BridgeReloadLedger(bridge).read()).toEqual([]);
    bridge.stored.set('room-flip.reloads', '{"a":1}');
    expect(await new BridgeReloadLedger(bridge).read()).toEqual([]);
  });
});
