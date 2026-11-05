import type { AnalyticsData } from '../ports';

/** One sample per this much active, visible play (telemetry guide 1.1.2: about every 30 s). */
export const SAMPLE_ACTIVE_MS = 30_000;
/** Frame times kept per window; past it the latest ones replace the oldest (a 240 Hz screen fits). */
const CAPACITY = 8192;
const SLOW_FRAMES_MS = [50, 100, 250, 500, 1000] as const;

/** Counters the browser reports, per window (never a lifetime total, never a text). */
export type FaultKind = 'js_error' | 'unhandled_rejection' | 'webgl_context_loss';

const round1 = (value: number): number => Math.round(value * 10) / 10;

/**
 * The frames of one `performance_sample` window (Р6c). Frames count only while the game is active
 * (loaded, in view, not paused, no ad): `setActive(false)` drops the interval in progress, so a
 * gap in the background never becomes a frozen frame. Memory is taken once: a frame writes a
 * number into a preallocated array and bumps counters; sorting happens once per sample.
 */
export class FrameWindow {
  private readonly times = new Float64Array(CAPACITY);
  private count = 0;
  private activeMs = 0;
  private maxMs = 0;
  private readonly slow = new Uint32Array(SLOW_FRAMES_MS.length);
  private readonly faults: Record<FaultKind, number> = {
    js_error: 0,
    unhandled_rejection: 0,
    webgl_context_loss: 0,
  };
  private last: number | null = null;
  private active = false;
  private startedAt: number;

  constructor(
    now: number,
    private readonly fixed: { readonly targetFps: number; readonly gameVersion: string },
  ) {
    this.startedAt = now;
  }

  get isActive(): boolean {
    return this.active;
  }

  /** The game became active or idle: either way the interval in progress is not a frame. */
  setActive(active: boolean): void {
    this.active = active;
    this.last = null;
  }

  /** A frame of the game loop at `now` (ms, the loop's clock). */
  frame(now: number): void {
    if (!this.active) return;
    const last = this.last;
    this.last = now;
    if (last === null) return;
    const ms = now - last;
    if (ms <= 0) return;
    this.times[this.count % CAPACITY] = ms;
    this.count++;
    this.activeMs += ms;
    if (ms > this.maxMs) this.maxMs = ms;
    SLOW_FRAMES_MS.forEach((limit, i) => {
      if (ms > limit) this.slow[i] = (this.slow[i] ?? 0) + 1;
    });
  }

  fault(kind: FaultKind): void {
    this.faults[kind]++;
  }

  /** Enough active play for a sample. */
  get due(): boolean {
    return this.activeMs >= SAMPLE_ACTIVE_MS;
  }

  /**
   * The sample of the window so far, and a new window from `now`; null when no frame was counted
   * (the window then goes on).
   */
  take(now: number): AnalyticsData | null {
    if (this.count === 0) return null;
    const kept = Math.min(this.count, CAPACITY);
    const sorted = this.times.subarray(0, kept).sort();
    const at = (q: number): number => sorted[Math.min(kept - 1, Math.ceil(q * kept) - 1)] as number;
    const data: AnalyticsData = {
      target_fps: this.fixed.targetFps,
      window_ms: Math.round(now - this.startedAt),
      active_ms: Math.round(this.activeMs),
      frame_count: this.count,
      fps_avg: round1((this.count * 1000) / this.activeMs),
      // The 10th percentile of the FPS of single frames: the frame time of the 90th percentile.
      fps_p10: round1(1000 / at(0.9)),
      frame_time_p50_ms: round1(at(0.5)),
      frame_time_p95_ms: round1(at(0.95)),
      frame_time_p99_ms: round1(at(0.99)),
      frame_time_max_ms: round1(this.maxMs),
      frames_over_50ms: this.slow[0] as number,
      frames_over_100ms: this.slow[1] as number,
      frames_over_250ms: this.slow[2] as number,
      frames_over_500ms: this.slow[3] as number,
      frames_over_1000ms: this.slow[4] as number,
      webgl_context_loss_count: this.faults.webgl_context_loss,
      js_error_count: this.faults.js_error,
      unhandled_rejection_count: this.faults.unhandled_rejection,
      game_version: this.fixed.gameVersion,
    };
    this.reset(now);
    return data;
  }

  private reset(now: number): void {
    this.count = 0;
    this.activeMs = 0;
    this.maxMs = 0;
    this.slow.fill(0);
    this.faults.js_error = 0;
    this.faults.unhandled_rejection = 0;
    this.faults.webgl_context_loss = 0;
    this.startedAt = now;
    // The frame in progress goes on into the new window.
  }
}
