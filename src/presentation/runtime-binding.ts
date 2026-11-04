import type Phaser from 'phaser';

/** `Phaser.Core.Events.FOCUS`, as a string: this module stays loadable without Phaser (tests). */
const GAME_FOCUS = 'focus';
import type { RuntimeSnapshot, RuntimeState } from '../application/runtime-state';

/**
 * Mirrors platform pause and audio state onto Phaser: SDK pause pauses every running scene and all
 * sounds; resume restores exactly the scenes this binding paused. After an ad the runtime wakes
 * the game (`RuntimeState.wakeAfterAd`): the loop and the sound start again with no tap.
 */
export function bindRuntimeToGame(game: Phaser.Game, runtime: RuntimeState): () => void {
  const pausedByUs: string[] = [];
  let wasPaused = false;

  const apply = ({ paused, audioEnabled }: RuntimeSnapshot): void => {
    game.sound.setMute(!audioEnabled);
    if (paused === wasPaused) return;
    wasPaused = paused;
    if (paused) {
      for (const scene of game.scene.getScenes(true)) {
        game.scene.pause(scene.scene.key);
        pausedByUs.push(scene.scene.key);
      }
      game.sound.pauseAll();
    } else {
      for (const key of pausedByUs.splice(0)) game.scene.resume(key);
      game.sound.resumeAll();
    }
  };

  apply(runtime.current);
  const unsubscribe = runtime.subscribe(apply);
  const unwake = runtime.onWake(() => wakeGame(game));
  return () => {
    unsubscribe();
    unwake();
  };
}

/**
 * What a tap on the game would do after an ad, done without one. The ad took the window's focus:
 * Phaser then holds the audio context suspended (`pauseOnBlur`) and the loop out of focus until
 * the focus comes back, and in an iframe it comes back only with a tap. The FOCUS event resumes
 * both (sent only when the focus is gone); a loop put to sleep is woken; the window is asked for
 * the focus (the browser may refuse).
 */
export function wakeGame(game: Phaser.Game): void {
  // Only when the focus is really gone: Phaser's focus restarts the clock's cautious start (120
  // frames at most 1/60 s each), which on slow frames would slow every animation after an ad.
  if (!game.hasFocus) game.events.emit(GAME_FOCUS);
  if (game.loop.started && !game.loop.running) game.loop.wake();
  try {
    window.focus();
  } catch {
    /* a cross-origin parent may refuse; the game runs anyway */
  }
}
