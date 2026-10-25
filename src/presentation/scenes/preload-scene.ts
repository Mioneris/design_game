import Phaser from 'phaser';
import { queueAtlas, startupAtlases } from '../asset-loader';
import type { GameContext } from '../game-context';
import { SceneKey } from '../scene-keys';

/** Loads the atlases of the startup rooms (ui, living, portraits); lazy ones come on demand. */
export class PreloadScene extends Phaser.Scene {
  constructor(private readonly context: GameContext) {
    super(SceneKey.Preload);
  }

  preload(): void {
    const { manifest, root } = this.context;
    for (const atlas of startupAtlases(manifest)) queueAtlas(this.load, atlas, root);
  }

  create(): void {
    this.scene.start(SceneKey.Room);
  }
}
