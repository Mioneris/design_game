import Phaser from 'phaser';
import { EraseGrid, type Point } from '../domain/erase-grid';
import { BRUSH_KEY, BRUSH_PX, ensureBrushTexture, type Erasable } from './erase-stain';
import type { ScreenPoint } from './iso';
import { outsidePieces } from './peel-geometry';

/** The strip's own part reaches this far past its hit polygon (half a stroke of the art's outline), base px. */
const MASK_GROW = 1.5;

/** One picture of the surface: the old wall, or a crack, a web, a torn patch that lies on it. */
export interface StripLayer {
  /** Phaser texture key of the atlas and the frame inside it. */
  readonly atlasKey: string;
  readonly frame: string;
  /** Top-left of the frame against the anchor of the surface, base px. */
  readonly left: number;
  readonly top: number;
}

export interface EraseStripSpec {
  readonly id: string;
  /** Where the anchor of the surface (the corner (0, 0, 0) of the room) is, in the stage's coordinates. */
  readonly anchorAt: ScreenPoint;
  /** The strip's rectangle against the anchor, base px; it holds everything of the strip. */
  readonly rect: {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
  };
  /** The part of the surface that counts towards the progress, against the anchor. */
  readonly hit: readonly Point[];
  readonly layers: readonly StripLayer[];
  /** Raster scale of the atlas: the texture is shown at 1 / this. */
  readonly textureScale: number;
}

/**
 * One strip of wallpaper or floor (Ф10.2, 10.3): the surface and what lies on it drawn into a
 * render texture that holds only this band, so the brush can never wipe past the band into the
 * next strip. Everything else is `EraseStain`'s: the same brush, the same 16 x 16 grid, an explicit
 * `render()` after each change (T20). Which strip may be wiped now is the domain's `StripPeel`.
 */
export class EraseStrip implements Erasable {
  readonly rt: Phaser.GameObjects.RenderTexture;
  readonly grid: EraseGrid;
  readonly id: string;
  readonly origin: ScreenPoint;
  private readonly brush: Phaser.GameObjects.Image;
  private readonly hit: Point[];
  private readonly spec: EraseStripSpec;

  constructor(scene: Phaser.Scene, spec: EraseStripSpec) {
    this.spec = spec;
    this.id = spec.id;
    this.origin = spec.anchorAt;
    this.hit = spec.hit.map(([x, y]): Point => [x, y]);
    this.grid = new EraseGrid(this.hit);
    const { rect, textureScale: ts } = spec;
    this.rt = scene.add.renderTexture(
      spec.anchorAt.x + rect.left,
      spec.anchorAt.y + rect.top,
      Math.ceil((rect.right - rect.left) * ts),
      Math.ceil((rect.bottom - rect.top) * ts),
    );
    this.rt.setOrigin(0, 0).setScale(1 / ts);
    ensureBrushTexture(scene);
    this.brush = new Phaser.GameObjects.Image(scene, 0, 0, BRUSH_KEY);
    // `draw` only queues the picture: it has to live until `render` has drawn it (T20).
    const pictures = spec.layers.map((layer) => {
      const picture = new Phaser.GameObjects.Image(
        scene,
        0,
        0,
        layer.atlasKey,
        layer.frame,
      ).setOrigin(0, 0);
      this.rt.draw(picture, (layer.left - rect.left) * ts, (layer.top - rect.top) * ts);
      return picture;
    });
    // A slanted strip's box holds bits of its neighbours: only the strip's own part is kept.
    const cover = new Phaser.GameObjects.Graphics(scene);
    cover.fillStyle(0xffffff, 1);
    for (const piece of outsidePieces(rect, this.hit, MASK_GROW)) {
      cover.fillPoints(
        piece.map(([x, y]) => new Phaser.Math.Vector2((x - rect.left) * ts, (y - rect.top) * ts)),
        true,
      );
    }
    this.rt.erase(cover);
    this.rt.render();
    pictures.forEach((picture) => picture.destroy());
    cover.destroy();
  }

  get hitArea(): readonly [number, number][] {
    return this.hit;
  }

  eraseSegment(from: Point, to: Point, radius: number): boolean {
    const a = this.toLocal(from);
    const b = this.toLocal(to);
    if (!this.touches(a, b, radius)) return false;
    const { rect, textureScale: ts } = this.spec;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(length / (radius / 2)));
    this.brush.setScale((radius * 2 * ts) / BRUSH_PX);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      this.rt.erase(
        this.brush,
        (a[0] + (b[0] - a[0]) * t - rect.left) * ts,
        (a[1] + (b[1] - a[1]) * t - rect.top) * ts,
      );
    }
    this.rt.render();
    this.grid.paintSegment(a[0], a[1], b[0], b[1], radius);
    return true;
  }

  private toLocal(p: Point): Point {
    return [p[0] - this.origin.x, p[1] - this.origin.y];
  }

  private touches(a: Point, b: Point, radius: number): boolean {
    const { rect } = this.spec;
    return (
      Math.max(a[0], b[0]) + radius >= rect.left &&
      Math.min(a[0], b[0]) - radius <= rect.right &&
      Math.max(a[1], b[1]) + radius >= rect.top &&
      Math.min(a[1], b[1]) - radius <= rect.bottom
    );
  }
}
