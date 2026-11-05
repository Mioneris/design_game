import { describe, expect, it } from 'vitest';
import { FrameWindow, SAMPLE_ACTIVE_MS } from '../src/presentation/frame-window';

const FIXED = { targetFps: 60, gameVersion: '0.1.3' };

/** Frames every `ms` from `from`, `count` of them; returns the time of the last. */
function run(frames: FrameWindow, from: number, ms: number, count: number): number {
  let t = from;
  for (let i = 0; i < count; i++) {
    t += ms;
    frames.frame(t);
  }
  return t;
}

describe('FrameWindow', () => {
  it('counts nothing until the game is active (loading)', () => {
    const frames = new FrameWindow(0, FIXED);
    run(frames, 0, 16, 100);
    expect(frames.take(2000)).toBeNull();
  });

  it('measures frame times, percentiles and slow frames of the window', () => {
    const frames = new FrameWindow(0, FIXED);
    frames.setActive(true);
    frames.frame(0);
    let t = run(frames, 0, 20, 90); // 90 frames of 20 ms
    t = run(frames, t, 60, 8); // 8 of 60 ms
    t = run(frames, t, 120, 1);
    t = run(frames, t, 300, 1); // 100 frames in all
    const sample = frames.take(t + 5)!;
    expect(sample).toMatchObject({
      target_fps: 60,
      window_ms: t + 5,
      active_ms: 1800 + 480 + 120 + 300,
      frame_count: 100,
      frame_time_p50_ms: 20,
      frame_time_p95_ms: 60,
      frame_time_p99_ms: 120,
      frame_time_max_ms: 300,
      fps_p10: 50, // 90th percentile frame time: 20 ms
      frames_over_50ms: 10,
      frames_over_100ms: 2,
      frames_over_250ms: 1,
      frames_over_500ms: 0,
      frames_over_1000ms: 0,
      js_error_count: 0,
      unhandled_rejection_count: 0,
      webgl_context_loss_count: 0,
      game_version: '0.1.3',
    });
    expect(sample.fps_avg).toBeCloseTo((100 * 1000) / 2700, 1);
  });

  it('a pause or a hidden page is a gap, never a frozen frame', () => {
    const frames = new FrameWindow(0, FIXED);
    frames.setActive(true);
    frames.frame(0);
    let t = run(frames, 0, 16, 10);
    frames.setActive(false); // hidden: the loop stops
    t += 60_000;
    frames.frame(t); // a stray frame while idle is not counted either
    frames.setActive(true);
    frames.frame(t + 5); // the first frame back only starts the clock again
    t = run(frames, t + 5, 16, 10);
    const sample = frames.take(t)!;
    expect(sample.frame_count).toBe(20);
    expect(sample.active_ms).toBe(320);
    expect(sample.frame_time_max_ms).toBe(16);
    expect(sample.frames_over_1000ms).toBe(0);
    expect(sample.window_ms).toBe(t); // the wall clock includes the gap
  });

  it('is due after 30 s of active play, and the next window starts empty', () => {
    const frames = new FrameWindow(0, FIXED);
    frames.setActive(true);
    frames.frame(0);
    let t = run(frames, 0, 16, Math.floor(SAMPLE_ACTIVE_MS / 16) - 1);
    expect(frames.due).toBe(false);
    frames.fault('js_error');
    frames.fault('webgl_context_loss');
    t = run(frames, t, 16, 2);
    expect(frames.due).toBe(true);
    const first = frames.take(t)!;
    expect(first.js_error_count).toBe(1);
    expect(first.webgl_context_loss_count).toBe(1);
    expect(frames.due).toBe(false);
    t = run(frames, t, 16, 5);
    const second = frames.take(t)!;
    expect(second.frame_count).toBe(5); // the frame in progress went on into the new window
    expect(second.js_error_count).toBe(0);
    expect(second.window_ms).toBe(80);
  });

  it('a long session never grows the memory: the latest frames replace the oldest', () => {
    const frames = new FrameWindow(0, FIXED);
    frames.setActive(true);
    frames.frame(0);
    const t = run(frames, 0, 4, 20_000); // 250 fps for 80 s without a take
    const sample = frames.take(t)!;
    expect(sample.frame_count).toBe(20_000);
    expect(sample.frame_time_p99_ms).toBe(4);
  });
});
