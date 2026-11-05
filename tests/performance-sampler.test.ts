import type Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ActiveClock } from '../src/application/active-clock';
import type { AnalyticsData } from '../src/ports';
import { reportFrameError } from '../src/presentation/freeze-rules';
import { samplePerformance } from '../src/presentation/performance-sampler';

type Handler = (...args: unknown[]) => void;

/** Just what the sampler touches: the loop's target, the game events, the canvas. */
function fakeGame() {
  const handlers = new Map<string, Set<Handler>>();
  const canvasHandlers = new Map<string, Handler>();
  const events = {
    on: (name: string, fn: Handler) => {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name)!.add(fn);
    },
    once: (name: string, fn: Handler) => events.on(name, fn),
    off: (name: string, fn: Handler) => handlers.get(name)?.delete(fn),
  };
  const game = {
    loop: { targetFps: 60 },
    events,
    canvas: {
      addEventListener: (name: string, fn: Handler) => canvasHandlers.set(name, fn),
      removeEventListener: (name: string) => canvasHandlers.delete(name),
    },
  };
  return {
    game: game as unknown as Phaser.Game,
    step: (time: number) => handlers.get('step')?.forEach((fn) => fn(time, 16)),
    loseContext: () => canvasHandlers.get('webglcontextlost')?.({}),
    listeners: () => handlers.get('step')?.size ?? 0,
  };
}

const windowHandlers = new Map<string, Set<Handler>>();
beforeEach(() => {
  windowHandlers.clear();
  (globalThis as { window?: unknown }).window = {
    addEventListener: (name: string, fn: Handler) => {
      if (!windowHandlers.has(name)) windowHandlers.set(name, new Set());
      windowHandlers.get(name)!.add(fn);
    },
    removeEventListener: (name: string, fn: Handler) => windowHandlers.get(name)?.delete(fn),
  };
});
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});
const fire = (name: string) => windowHandlers.get(name)?.forEach((fn) => fn({}));

describe('samplePerformance', () => {
  it('counts only active visible play after game_ready, and sends one sample per ~30 s', async () => {
    let wall = 0;
    const clock = new ActiveClock(() => wall);
    const { game, step, loseContext, listeners } = fakeGame();
    const sent: AnalyticsData[] = [];
    let ready!: () => void;
    const stop = samplePerformance({
      game,
      activity: clock,
      ready: new Promise<void>((resolve) => (ready = resolve)),
      gameVersion: '0.1.3',
      send: (data) => sent.push(data),
      now: () => wall,
    });
    const frames = (count: number, ms = 20) => {
      for (let i = 0; i < count; i++) {
        wall += ms;
        step(wall);
      }
    };

    frames(200, 50); // loading: never measured
    ready();
    await Promise.resolve();
    frames(500); // 10 s
    clock.set('pause', true);
    wall += 120_000; // the platform paused the game for two minutes
    clock.set('pause', false);
    frames(250); // 5 s
    clock.set('hidden', true);
    wall += 600_000; // the page in the background
    step(wall);
    clock.set('hidden', false);
    frames(250); // 5 s
    clock.set('ad', true);
    frames(100, 500); // an ad on top: the game's frames do not count
    clock.set('ad', false);
    fire('error');
    fire('unhandledrejection');
    reportFrameError();
    loseContext();
    expect(sent).toEqual([]);
    // Each return to play (ready, after the pause, the page, the ad) only restarts the frame clock.
    frames(504); // 30 s of active play in all
    expect(sent).toHaveLength(1);
    const [sample] = sent;
    expect(sample).toMatchObject({
      target_fps: 60,
      frame_count: 1500,
      frame_time_max_ms: 20,
      frames_over_50ms: 0,
      js_error_count: 2,
      unhandled_rejection_count: 1,
      webgl_context_loss_count: 1,
      game_version: '0.1.3',
    });
    expect(sample!.active_ms).toBe(30_000);
    expect(sample!.window_ms).toBeGreaterThan(700_000);
    frames(100);
    expect(sent).toHaveLength(1);

    stop();
    expect(listeners()).toBe(0);
    expect(windowHandlers.get('error')?.size ?? 0).toBe(0);
  });
});
