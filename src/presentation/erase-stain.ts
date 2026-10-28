import Phaser from 'phaser';
import { EraseGrid, insidePolygon, type Point } from '../domain/erase-grid';
import type { ScreenPoint } from './iso';

export const BRUSH_KEY = 'erase-brush';
export const BRUSH_PX = 64;

/** Creates the round white brush texture used by `RenderTexture.erase`. */
export function ensureBrushTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(BRUSH_KEY)) return;
  const g = scene.make.graphics({}, false);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(BRUSH_PX / 2, BRUSH_PX / 2, BRUSH_PX / 2);
  g.generateTexture(BRUSH_KEY, BRUSH_PX, BRUSH_PX);
  g.destroy();
}

/**
 * What the brush works on: a render texture it erases from and the grid that tells how much is
 * gone. A stain and a strip of wallpaper or floor are both this, so the controller treats them alike.
 */
export interface Erasable {
  readonly rt: Phaser.GameObjects.RenderTexture;
  readonly grid: EraseGrid;
  /** The area that counts towards the progress, against `origin`. */
  readonly hitArea: readonly [number, number][];
  /** Where the local (0, 0) of `hitArea` lies, in the coordinates of the container it lives in. */
  readonly origin: ScreenPoint;
  /** Drags the brush from `from` to `to` (container coordinates); whether this one was touched. */
  eraseSegment(from: Point, to: Point, radius: number): boolean;
}

/** Everything an erasable stain needs from the art manifest and the dirt plan. */
export interface EraseStainSpec {
  readonly id: string;
  /** Polygon of the area that counts towards the progress, base px against the anchor. */
  readonly hit: readonly Point[];
  /** Frame size and where the anchor sits in it, base px. */
  readonly size: readonly [number, number];
  readonly anchor: readonly [number, number];
  /** Where the anchor is, in the coordinates of the container the stain lives in. */
  readonly at: ScreenPoint;
  /** Phaser texture key of the atlas and the frame inside it. */
  readonly atlasKey: string;
  readonly frame: string;
  /** Raster scale of the atlas: the texture is shown at 1 / this. */
  readonly textureScale: number;
}

/**
 * One erasable stain: the real asset drawn into a RenderTexture, a brush that erases it, and a 16 x 16
 * grid that tells how much is gone. T20: every change to the texture needs an explicit `render()`.
 * Coordinates of `eraseSegment` are those of `spec.at`.
 */
export class EraseStain implements Erasable {
  readonly rt: Phaser.GameObjects.RenderTexture;
  readonly grid: EraseGrid;
  readonly id: string;
  private readonly brush: Phaser.GameObjects.Image;
  private readonly hit: Point[];
  private readonly asset: { size: readonly [number, number]; anchor: readonly [number, number] };
  private readonly textureScale: number;
  /** Position of the anchor; `hit` is relative to it. */
  readonly origin: ScreenPoint;
  private readonly bounds: { minX: number; minY: number; maxX: number; maxY: number };
  private baseline = 0;

  constructor(scene: Phaser.Scene, spec: EraseStainSpec) {
    const { atlasKey, frame, size, anchor } = spec;
    this.id = spec.id;
    this.hit = spec.hit.map(([x, y]): Point => [x, y]);
    this.asset = { size, anchor };
    this.textureScale = spec.textureScale;
    this.grid = new EraseGrid(this.hit);
    this.origin = spec.at;
    const xs = this.hit.map((p) => p[0]);
    const ys = this.hit.map((p) => p[1]);
    this.bounds = {
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs),
      maxY: Math.max(...ys),
    };

    const [w, h] = size;
    const { textureScale } = this;
    this.rt = scene.add.renderTexture(
      this.origin.x,
      this.origin.y,
      w * textureScale,
      h * textureScale,
    );
    this.rt.setOrigin(anchor[0] / w, anchor[1] / h).setScale(1 / textureScale);

    ensureBrushTexture(scene);
    this.brush = new Phaser.GameObjects.Image(scene, 0, 0, BRUSH_KEY);

    const picture = new Phaser.GameObjects.Image(scene, 0, 0, atlasKey, frame).setOrigin(0, 0);
    this.rt.draw(picture, 0, 0);
    this.rt.render();
    picture.destroy();
  }

  /** The polygon that counts towards the progress, against the anchor. */
  get hitArea(): readonly [number, number][] {
    return this.hit;
  }

  /** Pointer position in base pixels -> position inside the stain picture, base pixels (anchor at 0, 0). */
  toLocal(worldX: number, worldY: number): Point {
    return [worldX - this.origin.x, worldY - this.origin.y];
  }

  private touches(a: Point, b: Point, radius: number): boolean {
    const { minX, minY, maxX, maxY } = this.bounds;
    return (
      Math.max(a[0], b[0]) + radius >= minX &&
      Math.min(a[0], b[0]) - radius <= maxX &&
      Math.max(a[1], b[1]) + radius >= minY &&
      Math.min(a[1], b[1]) - radius <= maxY
    );
  }

  /** Drags the brush from `from` to `to` (world base pixels). Returns whether this stain was touched. */
  eraseSegment(from: Point, to: Point, radius: number): boolean {
    const a = this.toLocal(from[0], from[1]);
    const b = this.toLocal(to[0], to[1]);
    if (!this.touches(a, b, radius)) return false;

    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(length / (radius / 2)));
    this.brush.setScale((radius * 2 * this.textureScale) / BRUSH_PX);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = (a[0] + (b[0] - a[0]) * t + this.asset.anchor[0]) * this.textureScale;
      const y = (a[1] + (b[1] - a[1]) * t + this.asset.anchor[1]) * this.textureScale;
      this.rt.erase(this.brush, x, y);
    }
    this.rt.render();
    this.grid.paintSegment(a[0], a[1], b[0], b[1], radius);
    return true;
  }

  /** Redraws the untouched stain. */
  reset(atlasKey: string, frame: string): void {
    const picture = new Phaser.GameObjects.Image(this.rt.scene, 0, 0, atlasKey, frame).setOrigin(
      0,
      0,
    );
    this.rt.clear();
    this.rt.draw(picture, 0, 0);
    this.rt.render();
    picture.destroy();
    this.grid.reset();
  }

  /** Share of the stain's pixels inside the hit polygon that are really gone, read back from the GPU. */
  measure(): Promise<number> {
    const [w, h] = this.asset.size;
    const width = w * this.textureScale;
    const height = h * this.textureScale;
    return new Promise((resolve) => {
      this.rt.snapshotArea(0, 0, width, height, (snapshot) => {
        const image = snapshot as HTMLImageElement;
        const read = () => {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return resolve(Number.NaN);
          ctx.drawImage(image, 0, 0);
          const data = ctx.getImageData(0, 0, width, height).data;
          const opaque = this.countOpaque(data, width, height);
          if (!this.baseline) this.baseline = opaque;
          resolve(this.baseline ? 1 - opaque / this.baseline : Number.NaN);
        };
        if (image.complete && image.naturalWidth) read();
        else image.addEventListener('load', read, { once: true });
      });
    });
  }

  /** Remembers the opaque pixel count of the fresh stain, the 0% of the read-back measure. */
  async captureBaseline(): Promise<void> {
    this.baseline = 0;
    await this.measure();
  }

  private countOpaque(data: Uint8ClampedArray, width: number, height: number): number {
    const ts = this.textureScale;
    const [ax, ay] = this.asset.anchor;
    const xs = this.hit.map((p) => p[0]);
    const ys = this.hit.map((p) => p[1]);
    const x0 = Math.max(0, Math.floor((Math.min(...xs) + ax) * ts));
    const x1 = Math.min(width - 1, Math.ceil((Math.max(...xs) + ax) * ts));
    const y0 = Math.max(0, Math.floor((Math.min(...ys) + ay) * ts));
    const y1 = Math.min(height - 1, Math.ceil((Math.max(...ys) + ay) * ts));
    let opaque = 0;
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const lx = x / ts - ax;
        const ly = y / ts - ay;
        if (!insidePolygon(this.hit, lx, ly)) continue;
        if ((data[(y * width + x) * 4 + 3] ?? 0) > 32) opaque += 1;
      }
    }
    return opaque;
  }
}
