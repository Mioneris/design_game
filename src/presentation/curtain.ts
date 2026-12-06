import Phaser from 'phaser';
import { beforeSnapshotKey } from './before-snapshot';
import { ROOM_BOUNDS } from './iso';
import { BASE_HEIGHT, BASE_WIDTH, RENDER_ZOOM } from './layout';

/** Slant of the curtain's edge, base px; 2:1 like the grid (the spike of Ф3.6 settled on 90). */
const SLANT = 90;
/** The picture of "before" lies under the room, which is a container at depth 0. */
const BEFORE_DEPTH = -1;
const SHAPE_PAD = 10;

/**
 * The curtain «до / после» (TZ, «Ядро геймплея» 4): the room as it was lies under the finished
 * one, and a slanted edge wipes the finished room in over it. T20: the finished room is a container
 * with a Mask filter whose shape is redrawn with the progress; once the wipe is over the filter is
 * switched off, so the finished room costs nothing afterwards.
 */
export class Curtain {
  private before: Phaser.GameObjects.Image | null = null;
  private shape: Phaser.GameObjects.Graphics | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly stage: Phaser.GameObjects.Container,
  ) {}

  /**
   * Hides the finished room behind the picture of "before" of `slot`. False when there is no such
   * picture (the scene lost it): the caller then skips the wipe and shows the room as it is.
   */
  begin(slot: string): boolean {
    const key = beforeSnapshotKey(slot);
    if (!this.scene.textures.exists(key)) return false;
    // Р8c: the room may be shown away from where portrait has it (the landscape result keeps it on
    // the left): the picture and the wipe follow the container, which rests at the overview (scale 1).
    this.before = this.scene.add
      .image(this.stage.x + ROOM_BOUNDS.left, this.stage.y + ROOM_BOUNDS.top, key)
      .setOrigin(0, 0)
      .setScale(1 / RENDER_ZOOM)
      .setDepth(BEFORE_DEPTH);
    this.shape = this.scene.make.graphics({}, false);
    this.stage.enableFilters();
    (this.stage as unknown as { renderFilters: boolean }).renderFilters = true;
    this.stage.filters?.internal.addMask(this.shape);
    this.setProgress(0);
    return true;
  }

  /** 0: only "before" is seen; 1: only the finished room. */
  setProgress(progress: number): void {
    const g = this.shape;
    if (!g) return;
    const p = Phaser.Math.Clamp(progress, 0, 1);
    // The wipe runs over the portrait column the room is drawn in, wherever the container puts it.
    const ox = this.stage.x;
    const oy = this.stage.y;
    const edge = ox + Phaser.Math.Linear(-SLANT, BASE_WIDTH + SLANT, p);
    g.clear();
    g.fillStyle(0xffffff, 1);
    g.beginPath();
    g.moveTo(ox - SHAPE_PAD, oy - SHAPE_PAD);
    g.lineTo(edge + SLANT / 2, oy - SHAPE_PAD);
    g.lineTo(edge - SLANT / 2, oy + BASE_HEIGHT + SHAPE_PAD);
    g.lineTo(ox - SHAPE_PAD, oy + BASE_HEIGHT + SHAPE_PAD);
    g.closePath();
    g.fillPath();
  }

  /** The wipe is over: no filter on the room, no picture of "before". */
  end(): void {
    // The mask and its texture are freed with the filter list (Phaser keeps them otherwise), so a
    // second wipe on the same container, or on the next room, starts clean.
    this.stage.filters?.internal.clear();
    (this.stage as unknown as { renderFilters: boolean }).renderFilters = false;
    this.before?.destroy();
    this.shape?.destroy();
    this.before = null;
    this.shape = null;
  }

  get active(): boolean {
    return this.shape !== null;
  }
}
