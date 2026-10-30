import Phaser from 'phaser';
import { atlasTextureKey } from './art-manifest';
import { pivotOf, type ItemPlan, type SpritePlan } from './item-plan';
import { project } from './iso';
import { RENDER_ZOOM } from './layout';
import { PORTRAIT_PARTS_SCALE, PORTRAIT_WINDOW, type PortraitPlan } from './portrait-plan';

/**
 * Phaser side of the assemblers: turns a plan into game objects, nothing else. Which parts, in what
 * order and where is decided by the plans (item-plan.ts, portrait-plan.ts), which the gallery draws
 * too. Atlases must already be loaded under `atlasTextureKey(atlas)`. Depth among items is the
 * caller's business (`plan.layer`, `order`, `sortKey`, `z` via `compareDrawOrder`).
 */
export function imageOf(
  scene: Phaser.Scene,
  sprite: Pick<SpritePlan, 'atlas' | 'frame' | 'origin' | 'textureScale'>,
): Phaser.GameObjects.Image {
  return new Phaser.GameObjects.Image(scene, 0, 0, atlasTextureKey(sprite.atlas), sprite.frame)
    .setOrigin(sprite.origin.x, sprite.origin.y)
    .setScale(1 / sprite.textureScale);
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

const FRAME_BACK = 'portrait-back';
const FRAME_RING = 'portrait-ring';

/**
 * The portrait centred on (x, y): every part shares the face centre. What lies between the back
 * and the ring is drawn into a render texture of the ring's window, so a pompom or a hat brim never
 * sticks out over the frame. The picture is made once per portrait (a new emotion builds a new one).
 */
export function buildPortrait(
  scene: Phaser.Scene,
  plan: PortraitPlan,
  x: number,
  y: number,
): Phaser.GameObjects.Container {
  const container = new Phaser.GameObjects.Container(scene, x, y);
  const parts = new Phaser.GameObjects.Container(scene, 0, 0);
  for (const sprite of plan.sprites) {
    if (sprite.assetId === FRAME_BACK) container.add(imageOf(scene, sprite));
    else if (sprite.assetId !== FRAME_RING) parts.add(imageOf(scene, sprite));
  }
  const ring = plan.sprites.find((s) => s.assetId === FRAME_RING);
  if (!ring) {
    container.add(parts);
    return container;
  }
  container.add(clipToWindow(scene, parts));
  container.add(imageOf(scene, ring));
  return container;
}

/**
 * T20: a render texture is the clip. The parts are drawn into the window's rectangle (what lies
 * outside is cut by the texture's edge) and the four corners are erased to the ring's radius.
 */
function clipToWindow(
  scene: Phaser.Scene,
  parts: Phaser.GameObjects.Container,
): Phaser.GameObjects.RenderTexture {
  const { left, top, right, bottom, radius } = PORTRAIT_WINDOW;
  const [w, h] = [right - left, bottom - top];
  const scale = RENDER_ZOOM;
  const rt = new Phaser.GameObjects.RenderTexture(scene, 0, 0, w * scale, h * scale);
  rt.setOrigin(-left / w, -top / h).setScale(1 / scale);
  scene.add.existing(rt);
  // The face centre stays where it was; the parts shrink about it to fit the window whole.
  parts.setScale(scale * PORTRAIT_PARTS_SCALE).setPosition(-left * scale, -top * scale);
  rt.draw(parts);

  const corners = new Phaser.GameObjects.Graphics(scene);
  corners.fillStyle(0xffffff, 1);
  const r = radius * scale;
  for (const [cx, cy, sx, sy] of [
    [0, 0, 1, 1],
    [w * scale, 0, -1, 1],
    [0, h * scale, 1, -1],
    [w * scale, h * scale, -1, -1],
  ] as const) {
    corners.beginPath();
    corners.moveTo(cx, cy);
    corners.lineTo(cx + sx * r, cy);
    // The arc about the inner centre, from the edge along the top to the edge along the side.
    const [from, to] = [Math.atan2(-sy, 0), Math.atan2(0, -sx)];
    corners.arc(cx + sx * r, cy + sy * r, r, from, to, sx * sy > 0);
    corners.closePath();
    corners.fillPath();
  }
  rt.erase(corners);
  rt.render();
  corners.destroy();
  parts.destroy();
  return rt;
}
