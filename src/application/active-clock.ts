import type { Unsubscribe } from '../ports';

/** What stops the game's time from counting as play (Р6c). */
export type IdleReason = 'pause' | 'ad' | 'hidden';

/**
 * Active play time: the time the page is in view, the platform has not paused the game and no ad
 * is on screen. Durations of analytics are measured on it (`duration_sec`), and the performance
 * sampler counts frames only while it runs. The host feeds the reasons; the time source is injected.
 */
export class ActiveClock {
  private readonly idle = new Set<IdleReason>();
  private readonly listeners = new Set<(active: boolean) => void>();
  /** Active time banked before the current active stretch. */
  private banked = 0;
  /** Start of the current active stretch; null while idle. */
  private since: number | null;

  constructor(private readonly now: () => number) {
    this.since = now();
  }

  get active(): boolean {
    return this.idle.size === 0;
  }

  /** Active milliseconds since the clock was made; it does not move while the game is idle. */
  elapsedMs(): number {
    return this.banked + (this.since === null ? 0 : this.now() - this.since);
  }

  set(reason: IdleReason, on: boolean): void {
    const was = this.active;
    if (on) this.idle.add(reason);
    else this.idle.delete(reason);
    const is = this.active;
    if (was === is) return;
    if (is) {
      this.since = this.now();
    } else {
      this.banked += this.since === null ? 0 : this.now() - this.since;
      this.since = null;
    }
    this.listeners.forEach((listener) => listener(is));
  }

  onChange(listener: (active: boolean) => void): Unsubscribe {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
