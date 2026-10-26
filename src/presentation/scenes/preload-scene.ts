import Phaser from 'phaser';
import { queueAtlas, startupAtlases } from '../asset-loader';
import type { GameContext } from '../game-context';
import { queueSfx } from '../sfx';
import { SceneKey } from '../scene-keys';

/** Loads the atlases of the startup rooms (ui, living, portraits) and the sounds; lazy atlases come on demand. */
export class PreloadScene extends Phaser.Scene {
  constructor(private readonly context: GameContext) {
    super(SceneKey.Preload);
  }

  preload(): void {
    const { manifest, root } = this.context;
    for (const atlas of startupAtlases(manifest)) queueAtlas(this.load, atlas, root);
    queueSfx(this.load);
  }

  create(): void {
    this.scene.start(SceneKey.Room);
  }
}
