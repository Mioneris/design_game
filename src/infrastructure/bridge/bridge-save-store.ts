import type { SaveStore, SaveUrgency, Unsubscribe } from '../../ports';
import type { BridgeLike } from './bridge-like';

/** The one key of the save under `bridge.storage` (R4); the value is the JSON string of application. */
export const BRIDGE_SAVE_KEY = 'room-flip.save';
/**
 * Small changes (a chosen variant, sound, cleaning progress) are written to the platform at most
 * once per this long, the latest save wins (R4, S4). Key moments (`urgency: 'now'`), the page going
 * away, a platform pause and ads skip the wait. 2 s was reported by the Playgama self-check as a
 * storage written too often (Р5-fix).
 * TODO(gate): re-check against the self-check and the QA Tool log after the sandbox run.
 */
export const SAVE_MIN_INTERVAL_MS = 15_000;

/** What the store needs to know about the page going away; replaced in tests. */
export interface PageLifecycle {
  /** The page is hidden or on its way out: nothing may wait any longer. */
  isLeaving(): boolean;
  onLeave(listener: () => void): Unsubscribe;
}

export function browserLifecycle(): PageLifecycle {
  let leaving = false;
  return {
    isLeaving: () => leaving || document.visibilityState === 'hidden',
    onLeave(listener) {
      const onHide = (): void => {
        if (document.visibilityState === 'hidden') listener();
      };
      const onPageHide = (): void => {
        leaving = true;
        listener();
      };
      const onPageShow = (): void => {
        leaving = false;
      };
      document.addEventListener('visibilitychange', onHide);
      window.addEventListener('pagehide', onPageHide);
      window.addEventListener('pageshow', onPageShow);
      return () => {
        document.removeEventListener('visibilitychange', onHide);
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('pageshow', onPageShow);
      };
    },
  };
}

interface Waiter {
  resolve(): void;
  reject(error: unknown): void;
}

/**
 * SaveStore over `bridge.storage`. Reads once; `lazy` writes are coalesced so a burst of commands
 * is one call per `SAVE_MIN_INTERVAL_MS`; `now` writes, a page that is leaving and `flush()` (before
 * and after an ad, on pause, before a reload) go out at once. The string of the save goes through untouched (`tryParseJson` off): format and
 * migrations stay in application (T3).
 */
export class BridgeSaveStore implements SaveStore {
  private pending: { raw: string; waiters: Waiter[] } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastWriteAt = Number.NEGATIVE_INFINITY;
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly bridge: BridgeLike,
    private readonly lifecycle: PageLifecycle = browserLifecycle(),
    private readonly minIntervalMs: number = SAVE_MIN_INTERVAL_MS,
  ) {
    lifecycle.onLeave(() => void this.flush().catch(() => undefined));
  }

  async load(): Promise<string | null> {
    try {
      const result = await this.bridge.storage.get([BRIDGE_SAVE_KEY], false);
      return storedString(result, BRIDGE_SAVE_KEY);
    } catch (error) {
      throw new Error('Save load failed', { cause: error });
    }
  }

  save(raw: string, urgency: SaveUrgency = 'lazy'): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const waiters = [...(this.pending?.waiters ?? []), { resolve, reject }];
      this.pending = { raw, waiters };
      const wait = this.lastWriteAt + this.minIntervalMs - Date.now();
      if (urgency === 'now' || this.lifecycle.isLeaving() || wait <= 0) {
        this.flush().catch(() => undefined);
      } else if (this.timer === null) {
        this.timer = setTimeout(() => void this.flush().catch(() => undefined), wait);
      }
    });
  }

  /** Writes what is waiting, if anything. Rejects when the write fails (so do the waiters). */
  flush(): Promise<void> {
    this.cancelTimer();
    const batch = this.pending;
    if (!batch) return this.tail.then(() => undefined);
    this.pending = null;
    this.lastWriteAt = Date.now();
    const write = this.tail.then(async () => {
      try {
        await this.bridge.storage.set([BRIDGE_SAVE_KEY], [batch.raw]);
        batch.waiters.forEach((w) => w.resolve());
      } catch (error) {
        const failure = new Error('Save write failed', { cause: error });
        batch.waiters.forEach((w) => w.reject(failure));
        throw failure;
      }
    });
    this.tail = write.catch(() => undefined);
    return write;
  }

  async clear(): Promise<void> {
    this.cancelTimer();
    this.pending?.waiters.forEach((w) => w.resolve());
    this.pending = null;
    try {
      await this.tail;
      await this.bridge.storage.delete([BRIDGE_SAVE_KEY]);
    } catch (error) {
      throw new Error('Save clear failed', { cause: error });
    }
  }

  private cancelTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}

/** `get` answers a list of keys with a list of values; an object by key is accepted too. */
export function storedString(result: unknown, key: string): string | null {
  const value = Array.isArray(result)
    ? result[0]
    : isRecord(result) && key in result
      ? result[key]
      : result;
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
