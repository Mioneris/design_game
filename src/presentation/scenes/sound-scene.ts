import Phaser from 'phaser';
import type { GameContext } from '../game-context';
import { markLoad } from '../load-marks';
import { SceneKey } from '../scene-keys';

/**
 * Loads the sound after `game_ready` (Р6a): 1.3 MB that the first screen does not need, and the
 * longest part of the start on a slow network. The scene draws nothing, starts the music once the
 * files are in and stops itself; a sound asked for before then is simply not played.
 */
export class SoundScene extends Phaser.Scene {
  constructor(private readonly context: GameContext) {
    super(SceneKey.Sound);
  }

  preload(): void {
    markLoad('sound-start');
    this.context.audio.queue(this.load);
  }

  create(): void {
    markLoad('sound-done');
    this.context.audio.startMusic();
    this.scene.stop();
  }
}
