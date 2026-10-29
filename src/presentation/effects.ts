import type Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';

const SPARK_KEY = 'fx-spark';
const SPARK_PX = 12;
/** Over the tray and its cards, under the tutorial's hint (500)... and the veil (1000). */
const OVER_UI_DEPTH = 600;
const SPARK_TINTS = [0xfff3a8, 0xffffff, 0xffb3d1, 0xa8ecff];

/** The round white dot every spark is made of, drawn once. */
function ensureSparkTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(SPARK_KEY)) return;
  const g = scene.make.graphics({}, false);
  g.fillStyle(0xffffff, 1).fillCircle(SPARK_PX / 2, SPARK_PX / 2, SPARK_PX / 2);
  g.generateTexture(SPARK_KEY, SPARK_PX, SPARK_PX);
  g.destroy();
}

/**
 * Particle effects of the cleaning. Positions are in the coordinates of the scene (base px), not
 * of the room container; the number of sparks is the `sparkCount` slider.
 */
export class Effects {
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  /** The same sparks over the UI (the tray's cards): a gift card turning from an ad. */
  private readonly sparksOver: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(
    scene: Phaser.Scene,
    private readonly feel: FeelSettings,
  ) {
    ensureSparkTexture(scene);
    const config = {
      emitting: false,
      lifespan: { min: 280, max: 620 },
      speed: { min: 40, max: 150 },
      angle: { min: 0, max: 360 },
      gravityY: 140,
      scale: { start: 0.55, end: 0 },
      alpha: { start: 1, end: 0 },
      tint: SPARK_TINTS,
    };
    this.sparks = scene.add.particles(0, 0, SPARK_KEY, config);
    this.sparksOver = scene.add.particles(0, 0, SPARK_KEY, config).setDepth(OVER_UI_DEPTH);
  }

  /** A puff of sparks drawn over the UI. */
  burstOverUi(x: number, y: number, count = this.feel.get('sparkCount')): void {
    if (count > 0) this.sparksOver.explode(count, x, y);
  }

  /** A puff of sparks at one point. */
  burst(x: number, y: number, count = this.feel.get('sparkCount')): void {
    if (count > 0) this.sparks.explode(count, x, y);
  }

  /** Sparks scattered over an area (a stain's remains vanishing). */
  scatter(points: readonly { x: number; y: number }[], count = this.feel.get('sparkCount')): void {
    if (count <= 0 || points.length === 0) return;
    for (let i = 0; i < count; i++) {
      const at = points[i % points.length] as { x: number; y: number };
      this.sparks.explode(1, at.x, at.y);
    }
  }

  destroy(): void {
    this.sparks.destroy();
    this.sparksOver.destroy();
  }
}
