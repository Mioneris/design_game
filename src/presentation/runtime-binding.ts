import type Phaser from 'phaser';
import type { RuntimeSnapshot, RuntimeState } from '../application/runtime-state';

/**
 * Mirrors platform pause and audio state onto Phaser: SDK pause pauses every running scene and all
 * sounds; resume restores exactly the scenes this binding paused.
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
  return runtime.subscribe(apply);
}
