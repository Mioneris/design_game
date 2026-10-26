import type { MixerConfig } from './sound-bank';

/**
 * The level of the music under things that must be heard: a fanfare ducks it for a while, an ad
 * holds it down for as long as it plays. Pure: asked for the gain at a moment, it moves from the
 * last answer towards the target at the speed of the fade (down) or the release (up).
 */
export class Ducker {
  private current = 1;
  private lastAt: number | null = null;
  private until = -Infinity;
  private readonly holds = new Set<string>();

  constructor(private readonly config: () => MixerConfig) {}

  /** Duck for `ms` from `now`; a longer duck already running is kept. */
  duckFor(now: number, ms: number): void {
    this.until = Math.max(this.until, now + ms);
  }

  /** Hold the duck down until released; `id` names who holds it (an ad, a pause). */
  hold(id: string, on: boolean): void {
    if (on) this.holds.add(id);
    else this.holds.delete(id);
  }

  /** Share of the music's own level to play at, in [duckGain, 1]. */
  gain(now: number): number {
    const { duckGain, duckFadeMs, duckReleaseMs } = this.config();
    const elapsed = this.lastAt === null ? 0 : Math.max(0, now - this.lastAt);
    this.lastAt = now;
    const ducked = this.holds.size > 0 || now < this.until;
    const depth = 1 - duckGain;
    if (ducked) {
      this.current =
        duckFadeMs <= 0
          ? duckGain
          : Math.max(duckGain, this.current - (depth * elapsed) / duckFadeMs);
    } else {
      this.current =
        duckReleaseMs <= 0 ? 1 : Math.min(1, this.current + (depth * elapsed) / duckReleaseMs);
    }
    return this.current;
  }
}
