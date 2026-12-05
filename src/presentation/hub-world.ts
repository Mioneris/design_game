import Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { Animator } from './animate';
import { imageOf, type BuiltItem } from './assemble';
import { FRAME_BLEED, bandOf } from './frame-bleed';
import { atlasTextureKey } from './art-manifest';
import { FONT_FAMILY, RENDER_ZOOM } from './layout';
import {
  BACKGROUND_TILE_WIDTH,
  type HubBehind,
  type HubPlan,
  type HubSprite,
  type Point,
} from './hub-plan';
import { DecorMotion } from './decor-motion';
import { pivotOf } from './item-plan';
import { wrapDrift } from './transition';

/** The tap on the order badge reaches this far past its picture, base px (a finger is wider). */
const MARK_HIT_PAD = 14;
/** Puffs leave the chimney this many times per life of a puff. */
const PUFFS_PER_LIFE = 4;
const PUFF_RISE = 30;
const PUFF_DRIFT = 10;
const QUEUED_ALPHA = 0.55;
const CLOUD_MARGIN = 90;

/**
 * The image of a sprite of the plan at its place. A swaying sprite turns about its pivot (STYLE §7),
 * so its origin and position are shifted there, which leaves the picture where it was drawn.
 */
function placed(
  scene: Phaser.Scene,
  sprite: HubSprite,
  moving: BuiltItem['moving'][number][],
  offsetX = 0,
): Phaser.GameObjects.Image {
  const image = imageOf(scene, sprite);
  if (sprite.animation) {
    const pivot = pivotOf(sprite);
    image
      .setOrigin(pivot.origin.x, pivot.origin.y)
      .setPosition(offsetX + sprite.x + pivot.dx, sprite.y + pivot.dy);
    moving.push({ image, animation: sprite.animation });
  } else {
    image.setPosition(offsetX + sprite.x, sprite.y);
  }
  return image;
}

/** A decor piece's image at its place, in its own scale (negative: mirrored), and moving if it moves. */
function decorImage(
  scene: Phaser.Scene,
  sprite: HubSprite,
  motion: DecorMotion,
  offsetX: number,
): Phaser.GameObjects.Image {
  const image = imageOf(scene, sprite);
  const scale = sprite.scale ?? 1;
  image.setScale(image.scaleX * scale, image.scaleY * Math.abs(scale));
  image.setPosition(offsetX + sprite.x, sprite.y);
  const { decor } = sprite;
  if (decor?.move) {
    motion.add({
      image,
      move: decor.move,
      x: offsetX + sprite.x,
      y: sprite.y,
      scaleX: image.scaleX,
      scaleY: image.scaleY,
      k: decor.k,
      u: decor.phase,
    });
  }
  return image;
}

/** Sky, drifting clouds and hills: tiles repeated sideways so that the camera can slide along the street. */
export class HubBackdrop {
  readonly container: Phaser.GameObjects.Container;
  private readonly clouds: { image: Phaser.GameObjects.Image; factor: number }[] = [];
  private readonly left: number;
  private readonly right: number;
  private readonly motion: DecorMotion;

  /** `tiles`: horizontal tile indices to lay (0 is the screen, 1 the next house to the right). */
  constructor(
    scene: Phaser.Scene,
    behind: readonly HubBehind[],
    tiles: readonly number[],
    private readonly feel: FeelSettings,
  ) {
    this.container = scene.add.container(0, 0);
    this.motion = new DecorMotion(feel);
    const last = Math.max(...tiles);
    this.left = Math.min(...tiles) * BACKGROUND_TILE_WIDTH - CLOUD_MARGIN;
    this.right = (last + 1) * BACKGROUND_TILE_WIDTH + CLOUD_MARGIN;
    // The sky is the first tiled picture; above it its own top row goes on up (Р8a: tall windows).
    const sky = behind.find((sprite) => sprite.tiled && !sprite.decor);
    for (const sprite of behind) {
      if (sprite.decor) {
        // A piece of the theme stays where it is on every tile of the street.
        for (const tile of tiles) {
          this.container.add(decorImage(scene, sprite, this.motion, tile * BACKGROUND_TILE_WIDTH));
        }
      } else if (sprite.tiled) {
        for (const tile of tiles) {
          const image = imageOf(scene, sprite).setPosition(
            sprite.x + tile * BACKGROUND_TILE_WIDTH,
            sprite.y,
          );
          // A hair wider than the tile: neighbours overlap, so no seam shows between them at a
          // zoom that is not a whole number (Р8a: the side tiles are on screen now).
          image.scaleX *= (BACKGROUND_TILE_WIDTH + TILE_OVERLAP) / BACKGROUND_TILE_WIDTH;
          if (sprite === sky) this.container.add(skyAbove(scene, image));
          this.container.add(image);
        }
      } else {
        const image = imageOf(scene, sprite).setPosition(sprite.x, sprite.y);
        this.container.add(image);
        // Not every cloud at one speed: the farther-looking ones are slower.
        this.clouds.push({ image, factor: 0.6 + ((sprite.x * 7 + sprite.y) % 10) / 12 });
      }
    }
  }

  update(deltaMs: number): void {
    this.motion.update(deltaMs);
    const speed = this.feel.get('hubCloudSpeed');
    for (const { image, factor } of this.clouds) {
      image.x = wrapDrift(image.x + (speed * factor * deltaMs) / 1000, this.left, this.right);
    }
  }

  destroy(): void {
    this.motion.clear();
    this.container.destroy();
  }
}

/** Base px a background tile reaches over its neighbour. */
const TILE_OVERLAP = 1;

/** The top row of a sky tile stretched up to the bleed: the sky goes on above the frame. */
function skyAbove(scene: Phaser.Scene, sky: Phaser.GameObjects.Image): Phaser.GameObjects.Image {
  const top = sky.y - sky.displayHeight * sky.originY;
  const band = bandOf(scene, sky, 0, 0.01);
  return band.setY(-FRAME_BLEED).setDisplaySize(band.displayWidth, top + FRAME_BLEED + 1);
}

interface Butterfly {
  readonly image: Phaser.GameObjects.Image;
  readonly home: Point;
  readonly unit: number;
  readonly phase: number;
}

/**
 * One house on its lot: the plan's sprites, the sway of the bushes and trees, smoke out of the
 * chimney, a butterfly and the badge of the order. It sits at `offsetX` in the stage, so that the
 * next house can stand beside it while the camera slides over.
 */
export class HubHouse {
  readonly container: Phaser.GameObjects.Container;
  /** The window images by room slot. */
  readonly windows: Phaser.GameObjects.Image[] = [];
  /** The badge of the order, hopping; null when no window is marked. */
  readonly mark: Phaser.GameObjects.Image | null;
  /** The dimmed badges of the rooms that wait: still, with their number on them. */
  readonly queued: Phaser.GameObjects.Image[] = [];
  readonly windowCenters: readonly Point[];
  private readonly butterflies: Butterfly[] = [];
  private readonly stops: (() => void)[] = [];
  private readonly smokeTimer: Phaser.Time.TimerEvent;
  private readonly motion: DecorMotion;
  private elapsed = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly plan: HubPlan,
    readonly offsetX: number,
    animator: Animator,
    private readonly feel: FeelSettings,
  ) {
    this.container = scene.add.container(0, 0);
    this.motion = new DecorMotion(feel);
    const moving: BuiltItem['moving'][number][] = [];
    const bySprite = new Map<HubSprite, Phaser.GameObjects.Image>();
    for (const sprite of plan.world) {
      const image = sprite.decor
        ? decorImage(scene, sprite, this.motion, offsetX)
        : placed(scene, sprite, moving, offsetX);
      bySprite.set(sprite, image);
      this.container.add(image);
    }
    for (const sprite of plan.windows) {
      const image = bySprite.get(sprite);
      if (image) this.windows.push(image);
    }
    this.windowCenters = plan.windowCenters.map((p) => ({ x: p.x + offsetX, y: p.y }));

    plan.butterflies.forEach((sprite, index) => {
      const image = imageOf(scene, sprite).setPosition(offsetX + sprite.x, sprite.y);
      this.container.add(image);
      this.butterflies.push({
        image,
        home: { x: offsetX + sprite.x, y: sprite.y },
        unit: image.scaleX,
        phase: index * 2.1,
      });
    });

    if (plan.mark) {
      const mark = imageOf(scene, plan.mark).setPosition(offsetX + plan.mark.x, plan.mark.y);
      const baseY = plan.mark.y;
      const [w, h] = plan.mark.size;
      const pad = MARK_HIT_PAD * plan.mark.textureScale;
      mark.setInteractive(
        new Phaser.Geom.Rectangle(
          -pad,
          -pad,
          w * plan.mark.textureScale + 2 * pad,
          h * plan.mark.textureScale + 2 * pad,
        ),
        Phaser.Geom.Rectangle.Contains,
      );
      this.container.add(mark);
      this.mark = mark;
      this.stops.push(
        animator.pulse(
          () => 900,
          (v) => mark.setY(baseY - feel.get('hubMarkBounce') * v),
        ),
      );
    } else {
      this.mark = null;
    }

    // The rooms that wait their turn: the same badge, dimmed, with the number of the room on it.
    plan.queuedMarks.forEach((sprite, index) => {
      const badge = imageOf(scene, sprite)
        .setPosition(offsetX + sprite.x, sprite.y)
        .setAlpha(QUEUED_ALPHA);
      const [w, h] = sprite.size;
      const label = scene.add
        .text(
          offsetX + sprite.x + (0.5 - sprite.origin.x) * w,
          sprite.y + (0.5 - sprite.origin.y) * h,
          String(index + 2),
          {
            fontFamily: FONT_FAMILY,
            fontSize: '12px',
            fontStyle: 'bold',
            color: '#ffffff',
            resolution: RENDER_ZOOM,
          },
        )
        .setOrigin(0.5)
        .setAlpha(QUEUED_ALPHA + 0.2);
      this.container.add([badge, label]);
      this.queued.push(badge);
    });

    // Snow and petals fall over the whole house.
    for (const sprite of plan.front) {
      this.container.add(decorImage(scene, sprite, this.motion, offsetX));
    }

    // The swaying plants (not in the container's own list: the animator drives the images).
    const item: BuiltItem = { container: this.container, moving, glow: [] };
    this.stops.push(animator.attach(item, `hub:${offsetX}`));

    const puff = plan.smoke[0];
    this.smokeTimer = scene.time.addEvent({
      delay: Math.max(100, feel.get('hubSmokeMs') / PUFFS_PER_LIFE),
      loop: true,
      callback: () => puff && this.puff(puff),
    });
  }

  /** Per-frame motion that is not a tween: the butterflies. */
  update(deltaMs: number): void {
    this.motion.update(deltaMs);
    this.elapsed += deltaMs / 1000;
    for (const b of this.butterflies) {
      const t = this.elapsed + b.phase;
      b.image.setPosition(
        b.home.x + 24 * Math.sin(t * 0.9) + 8 * Math.sin(t * 2.3),
        b.home.y + 10 * Math.sin(t * 1.3),
      );
      b.image.setScale(b.unit * (0.45 + 0.55 * Math.abs(Math.sin(t * 14))), b.unit);
      b.image.setAngle(12 * Math.cos(t * 0.9));
    }
  }

  /** The window of a room takes the look of another sprite (the room was just closed). */
  setWindow(slot: number, sprite: HubSprite): void {
    const image = this.windows[slot];
    image?.setTexture(atlasTextureKey(sprite.atlas), sprite.frame);
  }

  /** A short hop of one window (a room has just been finished). */
  popWindow(slot: number, onDone?: () => void): void {
    const image = this.windows[slot];
    if (!image) return onDone?.();
    const unit = image.scaleX;
    this.scene.tweens.add({
      targets: image,
      scaleX: unit * 1.3,
      scaleY: unit * 1.3,
      duration: 180,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => onDone?.(),
    });
  }

  private puff(sprite: HubSprite): void {
    const from = this.plan.smokeFrom;
    const image = imageOf(this.scene, sprite)
      .setPosition(this.offsetX + from.x, from.y)
      .setAlpha(0.9)
      .setScale(0.5 / sprite.textureScale);
    this.container.add(image);
    const unit = 1 / sprite.textureScale;
    this.scene.tweens.add({
      targets: image,
      x: image.x + PUFF_DRIFT,
      y: image.y - PUFF_RISE,
      alpha: 0,
      scaleX: unit * 1.5,
      scaleY: unit * 1.5,
      duration: this.feel.get('hubSmokeMs'),
      ease: 'Sine.easeOut',
      onComplete: () => image.destroy(),
    });
  }

  destroy(): void {
    this.smokeTimer.remove();
    for (const stop of this.stops) stop();
    this.stops.length = 0;
    this.motion.clear();
    this.container.destroy();
  }
}
