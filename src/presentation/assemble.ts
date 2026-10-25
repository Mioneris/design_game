import Phaser from 'phaser';
import { atlasTextureKey } from './art-manifest';
import { pivotOf, type ItemPlan, type SpritePlan } from './item-plan';
import { project } from './iso';
import { TEXTURE_SCALE } from './layout';
import type { PortraitPlan } from './portrait-plan';

/**
 * Phaser side of the assemblers: turns a plan into game objects, nothing else. Which parts, in what
 * order and where is decided by the plans (item-plan.ts, portrait-plan.ts), which the gallery draws
 * too. Atlases must already be loaded under `atlasTextureKey(atlas)`. Depth among items is the
 * caller's business (`plan.layer`, `order`, `sortKey`, `z` via `compareDrawOrder`).
 */
function imageOf(
  scene: Phaser.Scene,
  sprite: Pick<SpritePlan, 'atlas' | 'frame' | 'origin'>,
): Phaser.GameObjects.Image {
  return new Phaser.GameObjects.Image(scene, 0, 0, atlasTextureKey(sprite.atlas), sprite.frame)
    .setOrigin(sprite.origin.x, sprite.origin.y)
    .setScale(1 / TEXTURE_SCALE);
}

/** An assembled item with the parts that move, so that animate.ts can drive them. */
export interface BuiltItem {
  readonly container: Phaser.GameObjects.Container;
  readonly moving: readonly {
    readonly image: Phaser.GameObjects.Image;
    readonly animation: NonNullable<SpritePlan['animation']>;
  }[];
  /** Glow rings outer to inner, each with the opacity it has at rest. */
  readonly glow: readonly { readonly shape: Phaser.GameObjects.Ellipse; readonly alpha: number }[];
}

/**
 * One container per item, at the projected anchor; parts are children in drawing order. A moving
 * part turns about its pivot (STYLE §7), so its origin and position are shifted to there.
 */
export function buildItem(scene: Phaser.Scene, plan: ItemPlan): BuiltItem {
  const at = project(plan.place.u, plan.place.v, plan.place.z);
  const container = new Phaser.GameObjects.Container(scene, at.x, at.y);
  const moving: {
    image: Phaser.GameObjects.Image;
    animation: NonNullable<SpritePlan['animation']>;
  }[] = [];
  for (const sprite of plan.sprites) {
    const image = imageOf(scene, sprite);
    if (sprite.animation) {
      const pivot = pivotOf(sprite);
      image.setOrigin(pivot.origin.x, pivot.origin.y).setPosition(pivot.dx, pivot.dy);
      moving.push({ image, animation: sprite.animation });
    }
    container.add(image);
  }
  const glow: { shape: Phaser.GameObjects.Ellipse; alpha: number }[] = [];
  if (plan.glow) {
    const color = Phaser.Display.Color.HexStringToColor(plan.glow.color).color;
    for (const ring of plan.glow.rings) {
      const shape = new Phaser.GameObjects.Ellipse(
        scene,
        plan.glow.dx,
        plan.glow.dy,
        ring.radius * 2,
        ring.radius * 2,
        color,
        ring.alpha,
      );
      container.add(shape);
      glow.push({ shape, alpha: ring.alpha });
    }
  }
  return { container, moving, glow };
}

/** The portrait centred on (x, y): every part shares the face centre. */
export function buildPortrait(
  scene: Phaser.Scene,
  plan: PortraitPlan,
  x: number,
  y: number,
): Phaser.GameObjects.Container {
  const container = new Phaser.GameObjects.Container(scene, x, y);
  for (const sprite of plan.sprites) container.add(imageOf(scene, sprite));
  return container;
}
