import type Phaser from 'phaser';
import type { AnalyticsData, Unsubscribe } from '../ports';
import { FrameWindow } from './frame-window';
import { onFrameError } from './freeze-rules';

/** `Phaser.Core.Events.STEP` and `READY`, as strings: one event per frame of the loop; the canvas is there. */
const GAME_STEP = 'step';
const GAME_READY = 'ready';

export interface PerformanceSamplerDeps {
  readonly game: Phaser.Game;
  /** Whether play counts now (`ActiveClock`: in view, not paused, no ad) and when that changes. */
  readonly activity: {
    readonly active: boolean;
    onChange(listener: (active: boolean) => void): Unsubscribe;
  };
  /** Resolves once the player can play (`game_ready`): the loading is never measured. */
  readonly ready: Promise<void>;
  readonly gameVersion: string;
  /** Takes each sample: `analytics.track('performance_sample', data)`. */
  readonly send: (data: AnalyticsData) => void;
  readonly now?: () => number;
}

/**
 * `performance_sample` (Р6c, telemetry guide 1.1.2): the frames of active, visible play are
 * counted in a `FrameWindow`; about every 30 s of it one sample goes out. Per frame it reads the
 * loop's timestamp and writes one number: no allocation, no measurable cost.
 */
export function samplePerformance(deps: PerformanceSamplerDeps): () => void {
  const { game, activity } = deps;
  const now = deps.now ?? (() => performance.now());
  const frames = new FrameWindow(now(), {
    targetFps: game.loop.targetFps,
    gameVersion: deps.gameVersion,
  });
  let loaded = false;
  let stopped = false;
  const sync = (): void => frames.setActive(loaded && activity.active);

  const onStep = (time: number): void => {
    if (!frames.isActive) return;
    frames.frame(time);
    if (!frames.due) return;
    const data = frames.take(now());
    if (data) deps.send(data);
  };
  const onError = (): void => frames.fault('js_error');
  const onRejection = (): void => frames.fault('unhandled_rejection');
  const onContextLost = (): void => frames.fault('webgl_context_loss');

  game.events.on(GAME_STEP, onStep);
  // Errors: uncaught ones reach the window, the ones of a frame are caught by the freeze guard.
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  const unframe = onFrameError(onError);
  const watchCanvas = (): void => game.canvas?.addEventListener('webglcontextlost', onContextLost);
  if (game.canvas) watchCanvas();
  else game.events.once(GAME_READY, watchCanvas);
  const unsubscribe = activity.onChange(sync);
  void deps.ready.then(() => {
    if (stopped) return;
    loaded = true;
    sync();
  });

  return () => {
    stopped = true;
    game.events.off(GAME_STEP, onStep);
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    unframe();
    game.events.off(GAME_READY, watchCanvas);
    game.canvas?.removeEventListener('webglcontextlost', onContextLost);
    unsubscribe();
  };
}
