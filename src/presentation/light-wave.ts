import Phaser from 'phaser';
import { fullRadius, type WaveArea, type WavePoint } from './light-wave-math';

/** Widths of the three circles of the ring (STYLE §17.1), outer to inner, and the opacity of each. */
const RING = [
  { width: 22, alpha: 0.22 },
  { width: 9, alpha: 0.5 },
  { width: 2.4, alpha: 1 },
] as const;

/**
 * The ring of light (TZ, «Тема мира»): from a point a circle spreads over the screen; inside it the
 * `after` container is seen, outside it `before`. T20: `after` carries a Mask filter whose shape
 * is the circle, redrawn with the progress; `end` takes the filter off, so the finished scene
 * costs nothing afterwards. `before` lies under `after` and is not touched.
 */
export class LightWave {
  private shape: Phaser.GameObjects.Graphics | null = null;
  private ring: Phaser.GameObjects.Graphics | null = null;
  private readonly reach: number;

  constructor(
    private readonly scene: Phaser.Scene,
    /** The scene drawn in the new theme, over the old one. */
    private readonly after: Phaser.GameObjects.Container,
    /** Where the ring is drawn: a container over both. */
    private readonly overlay: Phaser.GameObjects.Container,
    private readonly center: WavePoint,
    private readonly color: number,
    /** What the window shows around the frame (Р8a); the frame alone when not given. */
    area?: WaveArea,
  ) {
    this.reach = fullRadius(center, area);
  }

  get active(): boolean {
    return this.shape !== null;
  }

  begin(): void {
    this.shape = this.scene.make.graphics({}, false);
    this.after.enableFilters();
    (this.after as unknown as { renderFilters: boolean }).renderFilters = true;
    this.after.filters?.internal.addMask(this.shape);
    this.ring = this.scene.add.graphics();
    this.overlay.add(this.ring);
    this.setProgress(0);
  }

  /** 0: only the old scene; 1: only the new one. */
  setProgress(progress: number): void {
    const { shape, ring } = this;
    if (!shape || !ring) return;
    const radius = Phaser.Math.Clamp(progress, 0, 1) * this.reach;
    shape.clear();
    shape.fillStyle(0xffffff, 1);
    shape.fillCircle(this.center.x, this.center.y, Math.max(radius, 0.01));
    ring.clear();
    if (progress <= 0 || progress >= 1) return;
    for (const { width, alpha } of RING) {
      ring.lineStyle(width, this.color, alpha);
      ring.strokeCircle(this.center.x, this.center.y, radius);
    }
  }

  end(): void {
    this.after.filters?.internal.clear();
    (this.after as unknown as { renderFilters: boolean }).renderFilters = false;
    this.shape?.destroy();
    this.ring?.destroy();
    this.shape = null;
    this.ring = null;
  }
}
