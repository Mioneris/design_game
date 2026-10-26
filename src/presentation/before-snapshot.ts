import Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { RoomView } from '../application/room-view';
import { buildItem } from './assemble';
import type { ArtManifest } from './art-manifest';
import { ROOM_BOUNDS } from './iso';
import { RENDER_ZOOM } from './layout';
import { planBefore } from './room-plan';

/** Texture key of the "before" picture of a room of the order (one per slot). */
export const beforeSnapshotKey = (slot: string): string => `room-before:${slot}`;

/**
 * The room as it was before the first task: all the dirt in place, drawn once into a texture of the
 * texture manager (the curtain of Ф7 shows it over the finished room). It is built from the plan
 * with every task not done, so it does not matter when the scene starts: before the first task,
 * in the middle of the cleaning or after it. T20: the render texture needs an explicit `render()`.
 */
export class BeforeSnapshot {
  private preview: Phaser.GameObjects.Image | null = null;
  private key: string | null = null;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly manifest: ArtManifest,
    private readonly feel: FeelSettings,
  ) {
    this.unsubscribe = feel.subscribe((name) => name === 'snapshotPreview' && this.showPreview());
  }

  /** Draws the picture and keeps it under `beforeSnapshotKey(slot)`. */
  capture(view: RoomView): void {
    const { scene } = this;
    const key = beforeSnapshotKey(view.slotId);
    const scale = RENDER_ZOOM;
    const width = Math.ceil((ROOM_BOUNDS.right - ROOM_BOUNDS.left) * scale);
    const height = Math.ceil((ROOM_BOUNDS.bottom - ROOM_BOUNDS.top) * scale);
    if (scene.textures.exists(key)) scene.textures.remove(key);

    const root = new Phaser.GameObjects.Container(
      scene,
      -ROOM_BOUNDS.left * scale,
      -ROOM_BOUNDS.top * scale,
    ).setScale(scale);
    for (const item of planBefore(this.manifest, view, true)) {
      root.add(buildItem(scene, item.plan).container);
    }
    const rt = scene.add.renderTexture(0, 0, width, height).setVisible(false);
    rt.draw(root);
    rt.render();
    rt.saveTexture(key);
    rt.destroy();
    root.destroy();
    this.key = key;
    this.showPreview();
  }

  destroy(): void {
    this.unsubscribe();
    this.preview?.destroy();
    this.preview = null;
  }

  /** Dev: the picture over the room, so that it can be seen to be right. */
  private showPreview(): void {
    this.preview?.destroy();
    this.preview = null;
    if (!this.key || !this.feel.get('snapshotPreview')) return;
    this.preview = this.scene.add
      .image(ROOM_BOUNDS.left, ROOM_BOUNDS.top, this.key)
      .setOrigin(0, 0)
      .setScale(1 / RENDER_ZOOM);
  }
}
