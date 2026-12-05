import Phaser from 'phaser';
import { BASE_HEIGHT, BASE_WIDTH } from './layout';

/**
 * Р8a: how far past the frame a scene's backdrop reaches, base units. The canvas covers the whole
 * window and shows the world around the frame; everything that continues the scene there (the sky,
 * the hills, a panel down to the bottom of a tall phone, a veil, a dim) is drawn this far, so no
 * window up to about 4:1 either way ever sees an edge, and a resize needs no redraw.
 */
export const FRAME_BLEED = 1200;

/** The frame and the bleed around it, base units (for a veil or a dim over everything). */
export const BLEED_BOX = {
  x: -FRAME_BLEED,
  y: -FRAME_BLEED,
  width: BASE_WIDTH + 2 * FRAME_BLEED,
  height: BASE_HEIGHT + 2 * FRAME_BLEED,
} as const;

/** A rectangle over the frame and its bleed: a veil or a dim that covers the whole window. */
export function bleedRect(
  scene: Phaser.Scene,
  color: number,
  alpha = 1,
): Phaser.GameObjects.Rectangle {
  return scene.add
    .rectangle(BLEED_BOX.x, BLEED_BOX.y, BLEED_BOX.width, BLEED_BOX.height, color, alpha)
    .setOrigin(0, 0);
}

/**
 * Makes a bleed rectangle take touches inside the frame only: the dim of a panel is drawn over the
 * whole window, but outside the frame nothing reacts, as before Р8a (the page there was not the game).
 */
export function touchInFrame(rect: Phaser.GameObjects.Rectangle): Phaser.GameObjects.Rectangle {
  return rect.setInteractive(
    new Phaser.Geom.Rectangle(-BLEED_BOX.x, -BLEED_BOX.y, BASE_WIDTH, BASE_HEIGHT),
    Phaser.Geom.Rectangle.Contains,
  );
}

/**
 * The frame of a horizontal band of `frame` (rows `from`..`to`, shares of its height), added to its
 * texture once and reused.
 */
export function bandFrame(
  frame: Phaser.Textures.Frame,
  from: number,
  to: number,
): Phaser.Textures.Frame {
  const texture = frame.texture;
  const name = `${frame.name}#band:${from}:${to}`;
  if (!texture.has(name)) {
    const top = Math.floor(frame.cutY + frame.cutHeight * from);
    const height = Math.max(1, Math.round(frame.cutHeight * (to - from)));
    texture.add(name, frame.sourceIndex, frame.cutX, top, frame.cutWidth, height);
  }
  return texture.get(name);
}

/**
 * A horizontal band of an image's picture (rows `from`..`to`, shares of its height), as a new image
 * the size of that band: stretched, it continues the picture past its edge with the picture's own
 * pixels (the panel's cream with its side outlines, the top of the sky), no new art and no colour
 * guessed. The band's frame is added to the texture once and reused.
 */
export function bandOf(
  scene: Phaser.Scene,
  image: Phaser.GameObjects.Image,
  from: number,
  to: number,
): Phaser.GameObjects.Image {
  const frame = image.frame;
  const texture = frame.texture;
  const band = bandFrame(frame, from, to);
  const name = band.name;
  const height = band.cutHeight;
  // A trimmed picture starts inside its frame (`frame.x`): the band lines up with the picture.
  const scaleX = image.displayWidth / frame.realWidth;
  const left = image.x - image.displayWidth * image.originX + frame.x * scaleX;
  return scene.add
    .image(left, 0, texture.key, name)
    .setOrigin(0, 0)
    .setDisplaySize(frame.cutWidth * scaleX, height);
}

/**
 * The continuation of a panel that lies on the frame's bottom edge (the card, the tray), down past
 * the frame: a band from the panel's middle stretched under it. Tall phones show it as the cream
 * strip under the panel (decision 30.10.2026); a wide window does not see it at all.
 */
export function panelBelow(
  scene: Phaser.Scene,
  panel: Phaser.GameObjects.Image,
  bottom: number,
): Phaser.GameObjects.Image {
  /** Over the panel's own bottom outline, so the strip reads as one panel with it. */
  const OVERLAP = 4;
  const band = bandOf(scene, panel, 0.5, 0.52);
  return band.setY(bottom - OVERLAP).setDisplaySize(band.displayWidth, FRAME_BLEED + OVERLAP);
}
