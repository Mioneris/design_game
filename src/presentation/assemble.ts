import Phaser from 'phaser';
import { atlasTextureKey } from './art-manifest';
import type { ItemPlan, SpritePlan } from './item-plan';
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

/** One container per item, at the projected anchor; parts are children in drawing order. */
export function buildItem(scene: Phaser.Scene, plan: ItemPlan): Phaser.GameObjects.Container {
  const at = project(plan.place.u, plan.place.v, plan.place.z);
  const container = new Phaser.GameObjects.Container(scene, at.x, at.y);
  for (const sprite of plan.sprites) container.add(imageOf(scene, sprite));
  if (plan.glow) {
    const color = Phaser.Display.Color.HexStringToColor(plan.glow.color).color;
    for (const ring of plan.glow.rings) {
      container.add(
        new Phaser.GameObjects.Ellipse(
          scene,
          plan.glow.dx,
          plan.glow.dy,
          ring.radius * 2,
          ring.radius * 2,
          color,
          ring.alpha,
        ),
      );
    }
  }
  return container;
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
