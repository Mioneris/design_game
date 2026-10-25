import Phaser from 'phaser';
import { TEXTURE_SCALE } from '../layout';
import { SceneKey } from '../scene-keys';

export const PLATE_TEXTURE = 'placeholder-plate';

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Preload);
  }

  create(): void {
    // Placeholder art drawn at TEXTURE_SCALE x so the x2 texture convention is exercised from Ф1.
    const s = TEXTURE_SCALE;
    const width = 300 * s;
    const height = 200 * s;
    const graphics = this.make.graphics({}, false);
    graphics.fillStyle(0xf2d7a1, 1);
    graphics.fillRoundedRect(0, 0, width, height, 24 * s);
    graphics.lineStyle(2 * s, 0x8a5a2b, 1);
    graphics.strokeRoundedRect(s, s, width - 2 * s, height - 2 * s, 24 * s);
    graphics.generateTexture(PLATE_TEXTURE, width, height);
    graphics.destroy();

    this.scene.start(SceneKey.Room);
  }
}
