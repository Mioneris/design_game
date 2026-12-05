import Phaser from 'phaser';
import {
  atlasFor,
  atlasTextureKey,
  frameName,
  originOf,
  textureScaleOf,
  type ArtAsset,
  type ArtManifest,
} from './art-manifest';
import { FONT_FAMILY, INK, RENDER_ZOOM } from './layout';
import { bandFrame } from './frame-bleed';

const UI_ROOM = 'ui';
/** A tap is a short touch that stays put: longer or further is a drag (the zone strip scrolls). */
const TAP_MAX_DISTANCE = 16;
const TAP_MAX_MS = 600;
/** The pressed button sinks by this much (base px), like the ledge of the UI kit. */
const PRESS_DEPTH = 2;
/** The least touch area of a button, screen px (docs/FEEL.md). */
export const MIN_TOUCH = 44;

/**
 * The touch area of a piece, in screen px against its drawing (docs/FEEL.md: at least 44 × 44). It grows
 * the area, never the picture: `bias` says which way the missing height is added, `trimX` takes that
 * much off each side so that neighbours keep their gap, `maxH` keeps the area off a neighbour below.
 */
export interface HitSpec {
  readonly minW?: number;
  readonly minH?: number;
  readonly bias?: 'up' | 'down' | 'centre';
  readonly trimX?: number;
  readonly maxH?: number;
  /** The whole area moved down (screen px), to keep a gap to the neighbour above. */
  readonly shiftY?: number;
  /** The whole area moved right (screen px): a button at the end of a row whose whole width is the target. */
  readonly shiftX?: number;
}

/** Gives the object's input a rectangle of `spec`'s size; call it once the object is placed and scaled. */
export function growHit(
  object: Phaser.GameObjects.GameObject & { width: number; height: number },
  spec: HitSpec = {},
): void {
  const {
    minW = MIN_TOUCH,
    minH = MIN_TOUCH,
    bias = 'centre',
    trimX = 0,
    maxH,
    shiftY = 0,
    shiftX = 0,
  } = spec;
  const m = (
    object as unknown as Phaser.GameObjects.Components.Transform
  ).getWorldTransformMatrix();
  const sx = Math.hypot(m.a, m.b) || 1;
  const sy = Math.hypot(m.c, m.d) || 1;
  const w = object.width * sx;
  const h = object.height * sy;
  const growW = Math.max(0, minW - w);
  const height = Math.min(maxH ?? Infinity, Math.max(h, minH));
  const growH = height - h;
  const up = bias === 'up' ? growH : bias === 'down' ? 0 : growH / 2;
  const area = new Phaser.Geom.Rectangle(
    (trimX - growW / 2 + shiftX) / sx,
    (shiftY - up) / sy,
    (w + growW - 2 * trimX) / sx,
    height / sy,
  );
  if (!object.input) object.setInteractive(area, Phaser.Geom.Rectangle.Contains);
  else {
    object.input.hitArea = area;
    object.input.hitAreaCallback = Phaser.Geom.Rectangle.Contains;
  }
}

export interface ButtonSpec {
  /** UI kit piece (`btn-done`, `tab-on`...). */
  readonly id: string;
  readonly x: number;
  readonly y: number;
  /** Width in base px; the piece is stretched to it (3-slice). */
  readonly width: number;
  readonly label: string;
  readonly fontSize?: number;
  readonly color?: string;
  /** White labels on coloured buttons get the dark drop shadow of the kit. */
  readonly shadow?: boolean;
  /** Height of the lower ledge: the label sits above it. */
  readonly ledge?: number;
  /** A touch area other than the picture's (`growHit`). */
  readonly hit?: HitSpec;
}

export interface Button {
  readonly container: Phaser.GameObjects.Container;
  readonly background: Phaser.GameObjects.NineSlice;
  readonly text: Phaser.GameObjects.Text;
  /** Enabled buttons react to taps; disabled ones look grey and ignore them. */
  setEnabled(enabled: boolean): void;
}

/** Builds the pieces of art/src/ui/ out of the `ui` atlas; the kit is never redrawn by hand. */
export class UiKit {
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly manifest: ArtManifest,
  ) {}

  private get textureScale(): number {
    return textureScaleOf(this.manifest, UI_ROOM);
  }

  asset(id: string): ArtAsset {
    const asset = this.manifest.rooms[UI_ROOM]?.assets[id];
    if (!asset) throw new Error(`no UI piece "${id}"`);
    return asset;
  }

  private frameOf(id: string): { texture: string; frame: string } {
    const palette = this.manifest.defaultPalette;
    const atlas = atlasFor(this.manifest, UI_ROOM, palette);
    if (!atlas) throw new Error('no UI atlas');
    return { texture: atlasTextureKey(atlas.key), frame: frameName(UI_ROOM, id, palette) };
  }

  /** A fixed-size piece centred on (x, y): its anchor is the centre of the frame. */
  image(id: string, x: number, y: number): Phaser.GameObjects.Image {
    const asset = this.asset(id);
    const { texture, frame } = this.frameOf(id);
    const origin = originOf(asset);
    return this.scene.add
      .image(x, y, texture, frame)
      .setOrigin(origin.x, origin.y)
      .setScale(1 / this.textureScale);
  }

  /** A piece stretched to `width` (and `height` for 9-slice ones): 3-slice buttons, 9-slice bubble. */
  stretch(
    id: string,
    x: number,
    y: number,
    width: number,
    height?: number,
  ): Phaser.GameObjects.NineSlice {
    const asset = this.asset(id);
    const slices = asset.nineSlice;
    if (!slices) throw new Error(`UI piece "${id}" is not stretchable`);
    const [left, top, right, bottom] = slices;
    const { texture, frame } = this.frameOf(id);
    const three = top === 0 && bottom === 0;
    const k = this.textureScale;
    return this.scene.add
      .nineslice(
        x,
        y,
        texture,
        frame,
        width * k,
        three ? undefined : (height ?? asset.size[1]) * k,
        left * k,
        right * k,
        three ? 0 : top * k,
        three ? 0 : bottom * k,
      )
      .setScale(1 / k);
  }

  /**
   * Р8a: the middle band of a 3-slice piece, `width` wide, stretched down `height` from (x, top):
   * the piece going on past the frame's bottom (its outlines on the sides, its fill in between).
   */
  stretchBelow(
    id: string,
    x: number,
    top: number,
    width: number,
    height: number,
  ): Phaser.GameObjects.NineSlice {
    const [left, , right] = this.asset(id).nineSlice ?? [0, 0, 0, 0];
    const { texture, frame } = this.frameOf(id);
    const band = bandFrame(this.scene.textures.getFrame(texture, frame), 0.5, 0.52);
    const k = this.textureScale;
    return this.scene.add
      .nineslice(x, top, texture, band.name, width * k, undefined, left * k, right * k, 0, 0)
      .setOrigin(0.5, 0)
      .setScale(1 / k, height / band.cutHeight);
  }

  text(
    x: number,
    y: number,
    content: string,
    style: Phaser.Types.GameObjects.Text.TextStyle = {},
  ): Phaser.GameObjects.Text {
    return this.scene.add
      .text(x, y, content, {
        fontFamily: FONT_FAMILY,
        fontSize: '13px',
        color: INK,
        resolution: RENDER_ZOOM,
        ...style,
      })
      .setOrigin(0.5);
  }

  /** A stretched piece with a label on it. */
  button(spec: ButtonSpec): Button {
    const background = this.stretch(spec.id, 0, 0, spec.width);
    const text = this.text(0, -(spec.ledge ?? 0) / 2, spec.label, {
      fontSize: `${spec.fontSize ?? 13}px`,
      fontStyle: 'bold',
      color: spec.color ?? '#ffffff',
      ...(spec.shadow
        ? { shadow: { offsetX: 0, offsetY: 1.5, color: 'rgba(47,31,77,0.55)', fill: true } }
        : {}),
    });
    const container = this.scene.add.container(spec.x, spec.y, [background, text]);
    const button: Button = {
      container,
      background,
      text,
      setEnabled(enabled) {
        if (enabled) background.clearTint().setAlpha(1);
        else background.setTint(0x9a96a8).setAlpha(0.7);
        if (enabled) {
          background.setInteractive({ useHandCursor: true });
          if (spec.hit) growHit(background, spec.hit);
        } else background.disableInteractive();
      },
    };
    return button;
  }
}

/** Runs `onTap` for a short touch that ends on the object; `press` follows the finger down and up. */
export function onTap(
  target: Phaser.GameObjects.GameObject,
  callback: () => void,
  press?: (down: boolean) => void,
): void {
  target.on(Phaser.Input.Events.POINTER_DOWN, () => press?.(true));
  target.on(Phaser.Input.Events.POINTER_OUT, () => press?.(false));
  target.on(Phaser.Input.Events.POINTER_UP, (pointer: Phaser.Input.Pointer) => {
    press?.(false);
    if (pointer.getDistance() <= TAP_MAX_DISTANCE && pointer.getDuration() <= TAP_MAX_MS)
      callback();
  });
}

/** Sinks a button container while it is pressed. */
export function sinkOnPress(container: Phaser.GameObjects.Container): (down: boolean) => void {
  const rest = container.y;
  return (down) => container.setY(down ? rest + PRESS_DEPTH : rest);
}
