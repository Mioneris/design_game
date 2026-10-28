import Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import {
  atlasFor,
  atlasTextureKey,
  originOf,
  textureScaleOf,
  type ArtManifest,
} from './art-manifest';
import { PlaneStamps } from './plane-stamps';
import {
  GLINT_S,
  POP_FRAMES,
  POP_FRAME_S,
  PUFF_FRAMES,
  PUFF_FRAME_S,
  SHARD_FADE_S,
  SHARD_GRAVITY,
  SHARD_LIFE_S,
  flightAt,
  fxRoomOf,
  frameAt,
  glintAt,
  mayAddBit,
  mayAddCloud,
  surfaceMatrix,
  type Budget,
  type Flight,
  type Matrix,
  type Surface,
} from './clean-fx-math';

/** A piece laid on a plane and baked into a small texture of its own (see `CleanFx.bake`). */
export interface BakedPiece {
  readonly key: string;
  readonly originX: number;
  readonly originY: number;
  /** Base px per texel, the same as the atlas piece it was made from. */
  readonly scale: number;
}

/** A drawn effect piece: which atlas and frame, and how it stands (Ф10.7b, STYLE §16). */
export interface FxPicture {
  readonly texture: string;
  readonly frame: string;
  readonly scale: number;
  readonly origin: { readonly x: number; readonly y: number };
}

/** Atlases an order's room needs for the drawn effects (the `bathroom` one is the room's own). */
export const FX_ATLAS_ROOMS = ['clean'] as const;

interface Live {
  /** The image of a piece, given back to the pool when it is over; a stamp has none. */
  readonly image: Phaser.GameObjects.Image | null;
  readonly kind: 'bit' | 'cloud';
  readonly bornMs: number;
  /** One step at `ageS` seconds since the start; false once the piece is over. */
  readonly step: (ageS: number) => boolean;
  /** Called once when the piece is over. */
  readonly end?: () => void;
}

export interface BitOptions {
  readonly flight: Flight;
  readonly gravity?: number;
  readonly life?: number;
  readonly tail?: number;
  readonly scale?: number;
  /** The piece lands this far below where it was thrown from and lies there (scraps on a wall). */
  readonly land?: number;
  readonly delayS?: number;
}

export interface CloudOptions {
  readonly scale?: number;
  readonly delayS?: number;
  /** A puff rises this many px/s. */
  readonly rise?: number;
}

/**
 * The drawn effects of the cleaning: "pops", puffs, glints, shards, scraps, splinters, plaster
 * and the ring of an impact, all of them pictures from the atlas moved by the code (STYLE §16.4).
 * Pieces are pooled, a frame adds a bounded number of them (`Budget`, the sliders of the dev
 * panel) and nothing is allocated while they fly. `root` is put on top of the room, in the
 * coordinates of the stage.
 */
export class CleanFx {
  readonly root: Phaser.GameObjects.Container;
  private readonly pictures = new Map<string, FxPicture>();
  private readonly free: Phaser.GameObjects.Image[] = [];
  private live: Live[] = [];
  private bits = 0;
  private clouds = 0;
  private cloudsThisFrame = 0;
  private readonly rings = new Map<Surface, PlaneStamps>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly manifest: ArtManifest,
    private readonly feel: FeelSettings,
  ) {
    this.root = scene.add.container(0, 0);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
    this.live = [];
    this.free.length = 0;
    this.root.destroy();
  }

  /** The atlas frame of a piece; null while its atlas is not loaded (nothing is drawn then). */
  picture(id: string): FxPicture | null {
    const known = this.pictures.get(id);
    if (known) return known;
    const room = fxRoomOf(id);
    const asset = this.manifest.rooms[room]?.assets[id];
    const atlas = atlasFor(this.manifest, room, this.manifest.defaultPalette);
    if (!asset || !atlas) return null;
    const texture = atlasTextureKey(atlas.key);
    const frame = `${room}/${id}@${this.manifest.defaultPalette}`;
    if (!this.scene.textures.exists(texture) || !this.scene.textures.get(texture).has(frame)) {
      return null;
    }
    const picture: FxPicture = {
      texture,
      frame,
      scale: 1 / textureScaleOf(this.manifest, room),
      origin: originOf(asset),
    };
    this.pictures.set(id, picture);
    return picture;
  }

  /**
   * Piece `id` drawn once through the matrix of a plane (STYLE §16.2: sheared onto a wall, laid
   * on the floor), squashed by (`sx`, `sy`) on the plane first, into a texture of its own that
   * the first call makes and later calls find again. Phaser has no skew, and neither turned
   * containers nor meshes of atlas quads draw this reliably in 4.2.1, so the pictures are baked
   * at the atlas's own raster; nothing of this is in the build.
   */
  bake(id: string, matrix: Matrix, sx = 1, sy = 1, mirror = false): BakedPiece | null {
    const picture = this.picture(id);
    if (!picture) return null;
    const key = `fxplane:${id}:${matrix.map((n) => n.toFixed(3)).join(',')}:${sx.toFixed(3)}:${sy.toFixed(3)}:${mirror ? 'm' : ''}`;
    const frame = this.scene.textures.getFrame(picture.texture, picture.frame);
    const pivotX = picture.origin.x * frame.realWidth;
    const pivotY = picture.origin.y * frame.realHeight;
    // Raster px of the piece against its pivot, through the plane: M * diag(sx, sy).
    const m = mirror ? -1 : 1;
    const a = matrix[0] * sx * m;
    const b = matrix[1] * sx * m;
    const c = matrix[2] * sy;
    const d = matrix[3] * sy;
    const left = frame.x - pivotX;
    const top = frame.y - pivotY;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const [px, py] of [
      [left, top],
      [left + frame.width, top],
      [left, top + frame.height],
      [left + frame.width, top + frame.height],
    ] as const) {
      xs.push(a * px + c * py);
      ys.push(b * px + d * py);
    }
    const pad = 2;
    const minX = Math.min(...xs) - pad;
    const minY = Math.min(...ys) - pad;
    const width = Math.ceil(Math.max(...xs) + pad - minX);
    const height = Math.ceil(Math.max(...ys) + pad - minY);
    const baked: BakedPiece = {
      key,
      originX: -minX / width,
      originY: -minY / height,
      scale: picture.scale,
    };
    if (this.scene.textures.exists(key)) return baked;
    const canvas = this.scene.textures.createCanvas(key, width, height);
    const source = frame.source.image as CanvasImageSource | undefined;
    if (!canvas || !source) return null;
    const ctx = canvas.getContext();
    ctx.imageSmoothingEnabled = true;
    ctx.setTransform(a, b, c, d, -minX, -minY);
    ctx.drawImage(
      source,
      frame.cutX,
      frame.cutY,
      frame.cutWidth,
      frame.cutHeight,
      left,
      top,
      frame.width,
      frame.height,
    );
    canvas.refresh();
    return baked;
  }

  /** Puts piece `id` on an image (a new one or a pooled one): the picture, its origin, its scale. */
  apply(image: Phaser.GameObjects.Image, id: string, scale = 1): boolean {
    const picture = this.picture(id);
    if (!picture) return false;
    image
      .setTexture(picture.texture, picture.frame)
      .setOrigin(picture.origin.x, picture.origin.y)
      .setScale(picture.scale * scale);
    return true;
  }

  /** A pooled image holding piece `id`, not yet in any container; null if the piece cannot be drawn. */
  take(id: string, scale = 1): Phaser.GameObjects.Image | null {
    const image = this.free.pop() ?? new Phaser.GameObjects.Image(this.scene, 0, 0, '__DEFAULT');
    if (!this.apply(image, id, scale)) {
      this.free.push(image);
      return null;
    }
    return image.setAlpha(1).setAngle(0).setVisible(true);
  }

  /** Gives an image back to the pool (out of its container). */
  give(image: Phaser.GameObjects.Image): void {
    image.parentContainer?.remove(image);
    image.setVisible(false);
    this.free.push(image);
  }

  /** Stamps laid on the plane `matrix` makes (STYLE §16.2), over the room: for pieces that do not move with a sheet. */
  stamps(matrix: Matrix): PlaneStamps {
    return new PlaneStamps(this.scene, this, matrix);
  }

  // --- the pieces ---

  /** The "pop" of a broken tile: six frames, 0.042 s each. */
  pop(x: number, y: number, scale = 1.05, delayS = 0): void {
    this.cloud('pop-1', x, y, delayS, (age, image, pic) => {
      const n = frameAt(age, POP_FRAME_S, POP_FRAMES);
      if (n === null) return false;
      pic(`pop-${n}`, scale);
      return true;
    });
  }

  /** A puff of dust: six frames, 0.083 s each, rising a little. */
  puff(x: number, y: number, options: CloudOptions = {}): void {
    const { scale = 0.8, delayS = 0, rise = 16 } = options;
    this.cloud('puff-1', x, y, delayS, (age, image, pic) => {
      const n = frameAt(age, PUFF_FRAME_S, PUFF_FRAMES);
      if (n === null) return false;
      pic(`puff-${n}`, scale);
      image.setY(y - age * rise);
      return true;
    });
  }

  /** A four-ray star that swells and shrinks. */
  glint(x: number, y: number, variant: 'a' | 'b' | 'c', size = 0.9, delayS = 0): void {
    this.cloud(`glint-${variant}`, x, y, delayS, (age, image) => {
      const g = glintAt(age, GLINT_S);
      if (g === null) return false;
      image.setScale(this.scaleOf(`glint-${variant}`) * (0.4 + g * size)).setAlpha(g);
      return true;
    });
  }

  /** A shard of a broken tile, flying away. */
  shard(x: number, y: number, flight: Flight, variant: string): void {
    this.bit(`tile-shard-${variant}`, x, y, { flight });
  }

  /** A piece that flies (shard, splinter, scrap, plaster). Returns whether the budget took it. */
  bit(id: string, x: number, y: number, options: BitOptions): boolean {
    if (!mayAddBit(this.counts(), this.budget())) return false;
    const {
      flight,
      gravity = SHARD_GRAVITY,
      life = SHARD_LIFE_S,
      tail = SHARD_FADE_S,
      scale = 1,
      land,
      delayS = 0,
    } = options;
    const image = this.take(id, scale);
    if (!image) return false;
    let restAngle: number | null = null;
    this.push(image, 'bit', delayS, (age) => {
      const pose = flightAt(flight, age, gravity, life, tail);
      if (!pose) return false;
      let { dy, angle } = pose;
      if (land !== undefined && dy > land) {
        dy = land;
        restAngle ??= angle;
        angle = restAngle;
      }
      image
        .setPosition(x + pose.dx, y + dy)
        .setAngle(angle)
        .setAlpha(pose.alpha);
      return true;
    });
    image.setPosition(x, y);
    return true;
  }

  /** The ring that runs out from a blow on a surface (flattened onto it). */
  ring(surface: Surface, x: number, y: number, ms = 400): void {
    let batch = this.rings.get(surface);
    if (!batch) {
      batch = this.stamps(surfaceMatrix(surface));
      this.root.add(batch.root);
      this.rings.set(surface, batch);
    }
    const stretch = surface === 'floor' ? 1 : 1.9;
    const stamp = batch.add('impact-ring', { x, y, sy: stretch, scale: 0.4 });
    if (!stamp) return;
    this.pushLive(
      null,
      'cloud',
      0,
      (age) => {
        const g = age / (ms / 1000);
        if (g >= 1) return false;
        const s = 0.4 + g * 2.6;
        stamp.move({ x, y, sy: stretch, scale: s });
        return true;
      },
      () => stamp.setVisible(false),
    );
  }

  // --- insides ---

  private scaleOf(id: string): number {
    return this.picture(id)?.scale ?? 1;
  }

  private budget(): Budget {
    return {
      maxBits: this.feel.get('fxMaxBits'),
      maxClouds: this.feel.get('fxMaxClouds'),
      clouds: this.feel.get('fxCloudsPerFrame'),
    };
  }

  private counts(): { bits: number; clouds: number; cloudsThisFrame: number } {
    return { bits: this.bits, clouds: this.clouds, cloudsThisFrame: this.cloudsThisFrame };
  }

  private cloud(
    first: string,
    x: number,
    y: number,
    delayS: number,
    step: (
      age: number,
      image: Phaser.GameObjects.Image,
      pic: (id: string, scale: number) => void,
    ) => boolean,
  ): void {
    if (!mayAddCloud(this.counts(), this.budget())) return;
    const image = this.take(first);
    if (!image) return;
    image.setPosition(x, y);
    this.cloudsThisFrame++;
    this.push(image, 'cloud', delayS, (age) =>
      step(age, image, (id, scale) => {
        this.apply(image, id, scale);
      }),
    );
  }

  private push(
    image: Phaser.GameObjects.Image,
    kind: Live['kind'],
    delayS: number,
    step: Live['step'],
  ): void {
    if (!image.parentContainer) this.root.add(image);
    image.setVisible(delayS <= 0);
    this.pushLive(image, kind, delayS, step);
  }

  private pushLive(
    image: Phaser.GameObjects.Image | null,
    kind: Live['kind'],
    delayS: number,
    step: Live['step'],
    end?: () => void,
  ): void {
    if (kind === 'bit') this.bits++;
    else this.clouds++;
    this.live.push({ image, kind, bornMs: this.scene.time.now + delayS * 1000, step, end });
  }

  private onUpdate(time: number): void {
    this.cloudsThisFrame = 0;
    const alive: Live[] = [];
    for (const piece of this.live) {
      const age = (time - piece.bornMs) / 1000;
      if (age < 0) {
        alive.push(piece);
        continue;
      }
      if (piece.step(age)) {
        piece.image?.setVisible(true);
        alive.push(piece);
        continue;
      }
      if (piece.kind === 'bit') this.bits--;
      else this.clouds--;
      piece.end?.();
      if (piece.image) this.give(piece.image);
    }
    this.live = alive;
  }
}
