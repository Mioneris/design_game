import { describe, expect, it } from 'vitest';
import { MAX_RELOADS, mayReload, RELOAD_WINDOW_MS } from '../src/presentation/freeze-rules';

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
