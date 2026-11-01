import { describe, expect, it } from 'vitest';
import type { ReloadLedger } from '../src/ports';
import {
  claimReload,
  MAX_RELOADS,
  mayReload,
  RELOAD_WINDOW_MS,
} from '../src/presentation/freeze-rules';

describe('mayReload', () => {
  it('lets the first reloads through', () => {
    expect(mayReload([], 1000).allowed).toBe(true);
    expect(mayReload([500], 1000).allowed).toBe(MAX_RELOADS > 1);
  });

  it('stops a reload loop: no more than MAX_RELOADS within the window', () => {
    const now = 100_000;
    const recent = Array.from({ length: MAX_RELOADS }, (_, i) => now - 1000 * (i + 1));
    expect(mayReload(recent, now).allowed).toBe(false);
  });

  it('forgets reloads older than the window', () => {
    const now = 500_000;
    const old = [now - RELOAD_WINDOW_MS - 1, now - RELOAD_WINDOW_MS - 5000];
    const result = mayReload(old, now);
    expect(result.allowed).toBe(true);
    expect(result.kept).toEqual([]);
  });
});

describe('claimReload', () => {
  function ledger(initial: number[], fail: 'read' | 'write' | null = null) {
    const state = { times: initial };
    const port: ReloadLedger = {
      read: () => (fail === 'read' ? Promise.reject(new Error('r')) : Promise.resolve(state.times)),
      write: (times) => {
        if (fail === 'write') return Promise.reject(new Error('w'));
        state.times = [...times];
        return Promise.resolve();
      },
    };
    return { state, port };
  }

  it('grants a reload and writes it down', async () => {
    const { state, port } = ledger([]);
    expect(await claimReload(port, 1000)).toBe('granted');
    expect(state.times).toEqual([1000]);
  });

  it('stops a reload loop across reloads: the ledger remembers what the page cannot', async () => {
    const { port } = ledger([]);
    const results = [];
    for (let i = 0; i < MAX_RELOADS + 2; i++) results.push(await claimReload(port, 1000 + i));
    expect(results).toEqual([...Array(MAX_RELOADS).fill('granted'), 'limit', 'limit']);
  });

  it('a ledger that cannot be read is an empty one', async () => {
    expect(await claimReload(ledger([], 'read').port, 1000)).toBe('granted');
  });

  it('a ledger that cannot be written refuses the reload', async () => {
    expect(await claimReload(ledger([], 'write').port, 1000)).toBe('unwritable');
  });
});
