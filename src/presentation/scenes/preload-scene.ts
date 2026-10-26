import Phaser from 'phaser';
import { queueAtlas, startupAtlases } from '../asset-loader';
import type { GameContext } from '../game-context';
import { queueSfx } from '../sfx';
import { SceneKey } from '../scene-keys';
import type { HubSceneData, RoomSceneData } from '../scene-data';

/** Loads the atlases of the startup rooms (ui, living, portraits, hub) and the sounds; lazy atlases come on demand. */
export class PreloadScene extends Phaser.Scene {
  constructor(private readonly context: GameContext) {
    super(SceneKey.Preload);
  }

  preload(): void {
    const { manifest, root } = this.context;
    for (const atlas of startupAtlases(manifest)) queueAtlas(this.load, atlas, root);
    queueSfx(this.load);
  }

  /**
   * Where the game opens. The very first launch flies from the house into the room (TZ: no tap
   * needed), an order in progress goes on in its room, anything else starts on the hub.
   */
  create(): void {
    const { session } = this.context;
    if (session.activeOrder) {
      const data: RoomSceneData = { from: 'cold' };
      this.scene.start(SceneKey.Room, data);
      return;
    }
    const data: HubSceneData = { arrival: session.ordersCompleted === 0 ? 'intro' : 'cold' };
    this.scene.start(SceneKey.Hub, data);
  }
}
