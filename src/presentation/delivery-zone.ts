import type Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { Animator } from './animate';
import type { Point, Rect } from './camera-math';
import { dashes, deliveryPieces, inDeliveryArea } from './delivery-geometry';

const FILL = 0xffffff;
const EDGE_PINK = 0xff4d7d;
const DASH_PX = 7;
const GAP_PX = 5;
const BEAT_FROM = 0.55;
/** Fill opacity at rest and while the finger is in the area. */
const FILL_ALPHA = 0.2;
const FILL_ALPHA_HOT = 0.42;

/**
 * The delivery area of Ф6.1: while a piece of trash is held, the yard around the room glows softly
 * (light fill and a dashed edge, like the ring round a zone), brighter while the finger is inside.
 * Only drawn with Graphics. Geometry is in `delivery-geometry.ts`; the plate (the room's outline)
 * is given in scene coordinates when the area is shown.
 */
export class DeliveryZone {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly stopPulse: () => void;
  private readonly unsubscribe: () => void;
  private plate: readonly Point[] = [];
  private hot = false;
  private visible = false;

  constructor(
    scene: Phaser.Scene,
    private readonly window: Rect,
    private readonly feel: FeelSettings,
    animator: Animator,
  ) {
    this.graphics = scene.add.graphics().setVisible(false);
    this.stopPulse = animator.pulse(
      () => feel.get('deliveryPulseMs'),
      (v) => this.graphics.setAlpha(BEAT_FROM + (1 - BEAT_FROM) * v),
    );
    this.unsubscribe = feel.subscribe((key) => {
      if (key === 'deliveryInset' && this.visible) this.draw();
    });
  }

  /** Whether a scene point is in the area (with the inset of the sliders). */
  contains(p: Point): boolean {
    return inDeliveryArea(p, this.window, this.plate, this.feel.get('deliveryInset'));
  }

  /** The middle of the room: delivered pieces fly away from it. */
  get plateCenter(): Point {
    const xs = this.plate.map((p) => p.x);
    const ys = this.plate.map((p) => p.y);
    return {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
    };
  }

  show(plate: readonly Point[]): void {
    this.plate = plate;
    this.hot = false;
    this.visible = true;
    this.graphics.setVisible(true);
    this.draw();
  }

  /** The finger went into the area (or left it): the glow gets brighter (or softer). */
  setHot(hot: boolean): void {
    if (hot === this.hot) return;
    this.hot = hot;
    if (this.visible) this.draw();
  }

  hide(): void {
    this.visible = false;
    this.hot = false;
    this.graphics.setVisible(false).clear();
  }

  destroy(): void {
    this.unsubscribe();
    this.stopPulse();
    this.graphics.destroy();
  }

  private draw(): void {
    const inset = this.feel.get('deliveryInset');
    const g = this.graphics.clear();
    g.fillStyle(FILL, this.hot ? FILL_ALPHA_HOT : FILL_ALPHA);
    for (const piece of deliveryPieces(this.window, this.plate, inset)) {
      g.beginPath();
      piece.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
      g.closePath().fillPath();
    }
    for (const [a, b] of dashes(this.window, this.plate, inset, DASH_PX, GAP_PX)) {
      g.lineStyle(3, FILL, this.hot ? 0.9 : 0.55).lineBetween(a.x, a.y, b.x, b.y);
    }
    // The pink edge of the zone ring, thinner, over the white one.
    for (const [a, b] of dashes(this.window, this.plate, inset, DASH_PX, GAP_PX)) {
      g.lineStyle(1.5, EDGE_PINK, this.hot ? 1 : 0.8).lineBetween(a.x, a.y, b.x, b.y);
    }
  }
}
