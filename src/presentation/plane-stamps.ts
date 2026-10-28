import Phaser from 'phaser';
import type { CleanFx } from './clean-fx';
import { applyMatrix, type Matrix } from './clean-fx-math';

/** Where a stamp lies and how it stands. */
export interface StampPose {
  /** Its anchor on the screen. */
  readonly x: number;
  readonly y: number;
  /** Offset on the plane before it is laid on the surface, px (the reference's `translate` inside the matrix). */
  readonly px?: number;
  readonly py?: number;
  /** A squash on the plane before the matrix (the pit of a tile is a touch squashed); it is baked in. */
  readonly sx?: number;
  readonly sy?: number;
  /** A plain scale on top, any value (a swelling crack, a growing ring, a lump of plaster). */
  readonly scale?: number;
  /** Mirrored left to right (the edge of the sheet on the other side). */
  readonly mirror?: boolean;
}

/**
 * Pictures drawn flat, laid onto a wall or the floor by the matrix of its plane (STYLE §16.2).
 * Each stamp is an ordinary image whose texture is the piece baked through the matrix
 * (`CleanFx.bake`); it can change piece and place, or be hidden, without anything being allocated
 * but the first bake of a piece. `root` is built into the scene in the place the stamps lie.
 */
export class PlaneStamps {
  readonly root: Phaser.GameObjects.Container;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly fx: CleanFx,
    readonly matrix: Matrix,
  ) {
    this.root = scene.add.container(0, 0);
  }

  /** A new stamp showing piece `id`; null while its atlas is not loaded. */
  add(id: string, pose: StampPose): Stamp | null {
    const image = new Phaser.GameObjects.Image(this.scene, 0, 0, '__DEFAULT');
    const stamp = new Stamp(this, this.fx, image);
    if (!stamp.set(id, pose)) {
      image.destroy();
      return null;
    }
    this.root.add(image);
    return stamp;
  }

  destroy(): void {
    this.root.destroy();
  }
}

/** One picture of a `PlaneStamps`. */
export class Stamp {
  private id = '';
  private pose: StampPose = { x: 0, y: 0 };

  constructor(
    private readonly batch: PlaneStamps,
    private readonly fx: CleanFx,
    private readonly image: Phaser.GameObjects.Image,
  ) {}

  /** Shows piece `id` at `pose` (and shows the stamp, if it was hidden). */
  set(id: string, pose: StampPose): boolean {
    const { sx = 1, sy = 1, mirror = false, scale = 1, px = 0, py = 0 } = pose;
    const baked = this.fx.bake(id, this.batch.matrix, sx, sy, mirror);
    if (!baked) return false;
    const [ox, oy] = applyMatrix(this.batch.matrix, [px, py]);
    this.image
      .setTexture(baked.key)
      .setOrigin(baked.originX, baked.originY)
      .setScale(baked.scale * scale)
      .setPosition(pose.x + ox, pose.y + oy)
      .setVisible(true);
    this.id = id;
    this.pose = pose;
    return true;
  }

  /** The same piece, somewhere else or at another scale. */
  move(pose: StampPose): void {
    this.set(this.id, pose);
  }

  get visible(): boolean {
    return this.image.visible;
  }

  setVisible(visible: boolean): void {
    if (visible === this.image.visible) return;
    this.image.setVisible(visible);
  }

  get current(): StampPose {
    return this.pose;
  }
}
