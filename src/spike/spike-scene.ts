import Phaser from 'phaser';
import {
  atlasFor,
  frameName,
  paletteFor,
  textureScaleOf,
  type ArtAsset,
  type ArtManifest,
} from '../presentation/art-manifest';
import { BASE_HEIGHT, BASE_WIDTH, RENDER_ZOOM } from '../presentation/layout';
import { project } from '../presentation/iso';
import type { Point } from '../domain/erase-grid';
import { EraseStain } from '../presentation/erase-stain';

const ROOM = 'living';
const LAYER_ORDER = ['slab', 'floor', 'wall', 'wall-decor', 'floor-decal', 'object', 'fx'];
/** Slant of the curtain edge, base pixels; 2:1 like the grid. */
const CURTAIN_SLANT = 90;

export interface SpikeParams {
  manifest: ArtManifest;
  root: URL;
  /** Camera zoom: 1 for a 360 x 640 canvas, 2 for 720 x 1280. */
  zoom: 1 | 2;
}

export interface SpikeStats {
  fps: number;
  stains: { id: string; progress: number }[];
  palette: string;
  curtain: number;
  brush: number;
}

interface Entry {
  id: string;
  asset: ArtAsset;
  make: (scene: Phaser.Scene) => Phaser.GameObjects.GameObject;
}

const atlasKeyOf = (key: string): string => `atlas:${key}`;

/** Spike Ф3.6: erase on RenderTexture, curtain through the Mask filter, 360 x 640 against 720 x 1280. */
export class SpikeScene extends Phaser.Scene {
  private palette: string;
  private readonly loaded = new Set<string>();
  private before!: Phaser.GameObjects.Container;
  private after!: Phaser.GameObjects.Container;
  private curtainShape!: Phaser.GameObjects.Graphics;
  private curtain = 0;
  private brush = 12;
  private stains: EraseStain[] = [];
  private zoned: { image: Phaser.GameObjects.Image; id: string; asset: ArtAsset }[] = [];
  private last: Point | null = null;

  constructor(private readonly params: SpikeParams) {
    super('spike');
    this.palette = params.manifest.defaultPalette;
  }

  preload(): void {
    const { manifest, root } = this.params;
    for (const atlas of manifest.atlases.filter(
      (a) => a.room === ROOM && (!a.lazy || a.key === ROOM),
    ))
      this.loadAtlas(atlas.key, atlas.json, root);
  }

  private loadAtlas(key: string, json: string, root: URL): void {
    const url = new URL(json, root);
    const base = new URL('.', url).href;
    this.load.multiatlas(atlasKeyOf(key), url.href, base);
    this.loaded.add(key);
  }

  create(): void {
    const { manifest, zoom } = this.params;
    const cam = this.cameras.main;
    cam.setZoom(zoom);
    cam.centerOn(BASE_WIDTH / 2, BASE_HEIGHT / 2);
    cam.setBackgroundColor(0x6fa86a);

    this.before = this.add.container(0, 0);
    this.after = this.add.container(0, 0);
    this.buildLayer(this.before, (a) => a.state !== 'after', true);
    this.buildLayer(this.after, (a) => a.state !== 'before', false);

    // The "after" room is revealed through a Mask filter whose shape is a slanted wipe (T20).
    this.curtainShape = this.make.graphics({}, false);
    this.after.enableFilters();
    this.after.filters?.internal.addMask(this.curtainShape);
    this.drawCurtain();

    this.addSharpnessProbe();

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.last = [p.worldX, p.worldY];
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown || !this.last) return;
      const next: Point = [p.worldX, p.worldY];
      for (const stain of this.stains) stain.eraseSegment(this.last, next, this.brush);
      this.last = next;
    });
    this.input.on('pointerup', () => {
      this.last = null;
    });
    for (const stain of this.stains) void stain.captureBaseline();
    void manifest;
  }

  private buildLayer(
    container: Phaser.GameObjects.Container,
    pick: (asset: ArtAsset) => boolean,
    withStains: boolean,
  ): void {
    const { manifest } = this.params;
    const assets = Object.entries(manifest.rooms[ROOM]?.assets ?? {}).filter(([, a]) => pick(a));
    const entries: Entry[] = assets.map(([id, asset]) => ({
      id,
      asset,
      make: (scene) => this.makeSprite(scene, id, asset, withStains),
    }));
    // STYLE §8: layer, then `order` inside flat layers, `sortKey` then z inside `object`.
    entries.sort(
      (a, b) =>
        LAYER_ORDER.indexOf(a.asset.layer) - LAYER_ORDER.indexOf(b.asset.layer) ||
        (a.asset.layer === 'object'
          ? a.asset.sortKey - b.asset.sortKey || a.asset.place.z - b.asset.place.z
          : a.asset.order - b.asset.order),
    );
    for (const entry of entries) container.add(entry.make(this));
  }

  private makeSprite(
    scene: Phaser.Scene,
    id: string,
    asset: ArtAsset,
    withStains: boolean,
  ): Phaser.GameObjects.GameObject {
    const { manifest } = this.params;
    const palette = paletteFor(manifest, asset, this.palette);
    const atlas = atlasFor(manifest, ROOM, palette);
    if (!atlas) throw new Error(`no atlas for ${ROOM}@${palette}`);
    const key = atlasKeyOf(atlas.key);
    const frame = frameName(ROOM, id, palette);

    if (withStains && asset.interaction?.type === 'erase') {
      const stain = new EraseStain(scene, {
        id,
        hit: asset.interaction.hit,
        size: asset.size,
        anchor: asset.anchor,
        at: project(asset.place.u, asset.place.v, asset.place.z),
        atlasKey: key,
        frame,
        textureScale: textureScaleOf(manifest, ROOM),
      });
      this.stains.push(stain);
      return stain.rt;
    }
    const at = project(asset.place.u, asset.place.v, asset.place.z);
    const image = new Phaser.GameObjects.Image(scene, at.x, at.y, key, frame)
      .setOrigin(asset.anchor[0] / asset.size[0], asset.anchor[1] / asset.size[1])
      .setScale(1 / textureScaleOf(manifest, ROOM));
    if (asset.zone !== null && asset.state !== 'before') this.zoned.push({ image, id, asset });
    return image;
  }

  /** Thin lines and text at the bottom: what gets blurry when a 360 x 640 canvas is stretched on a dense screen. */
  private addSharpnessProbe(): void {
    const g = this.add.graphics();
    const top = 560;
    g.fillStyle(0xffffff, 1).fillRect(10, top, 340, 70);
    g.lineStyle(1, 0x000000, 1);
    for (let i = 0; i < 30; i += 1) g.lineBetween(14 + i * 4, top + 6, 14 + i * 4, top + 26);
    g.lineStyle(1, 0xff0078, 1)
      .strokeCircle(60, top + 48, 14)
      .strokeCircle(100, top + 48, 8);
    g.lineStyle(2, 0x2f1f4d, 1).strokeRect(130, top + 34, 40, 28);
    this.add
      .text(180, top + 30, 'Scrub & Style 12px', {
        fontFamily: 'sans-serif',
        fontSize: '12px',
        color: '#2f1f4d',
        resolution: RENDER_ZOOM,
      })
      .setOrigin(0, 0.5);
    this.add
      .text(180, top + 52, 'Тест чёткости 1234', {
        fontFamily: 'sans-serif',
        fontSize: '10px',
        color: '#6e6485',
        resolution: RENDER_ZOOM,
      })
      .setOrigin(0, 0.5);
  }

  /** 0 hides the "after" room, 1 shows all of it. */
  setCurtain(progress: number): void {
    this.curtain = Phaser.Math.Clamp(progress, 0, 1);
    this.drawCurtain();
  }

  private drawCurtain(): void {
    const g = this.curtainShape;
    const edge = Phaser.Math.Linear(-CURTAIN_SLANT, BASE_WIDTH + CURTAIN_SLANT, this.curtain);
    g.clear();
    g.fillStyle(0xffffff, 1);
    g.beginPath();
    g.moveTo(-10, -10);
    g.lineTo(edge + CURTAIN_SLANT / 2, -10);
    g.lineTo(edge - CURTAIN_SLANT / 2, BASE_HEIGHT + 10);
    g.lineTo(-10, BASE_HEIGHT + 10);
    g.closePath();
    g.fillPath();
  }

  /** Runs the wipe from one side to the other and back. */
  playCurtain(): void {
    this.tweens.killAll();
    const to = this.curtain < 0.5 ? 1 : 0;
    this.tweens.addCounter({
      from: this.curtain,
      to,
      duration: 1400,
      ease: 'Sine.easeInOut',
      onUpdate: (tween) => this.setCurtain(tween.getValue() ?? to),
    });
  }

  setBrush(radius: number): void {
    this.brush = radius;
  }

  resetStains(): void {
    const atlas = atlasFor(this.params.manifest, ROOM, this.params.manifest.defaultPalette);
    if (!atlas) return;
    for (const stain of this.stains) {
      stain.reset(
        atlasKeyOf(atlas.key),
        frameName(ROOM, stain.id, this.params.manifest.defaultPalette),
      );
      void stain.captureBaseline();
    }
  }

  /** Switches the palette of the zone items; a lazy atlas (premium) is loaded on first use. */
  async setPalette(palette: string): Promise<void> {
    const { manifest, root } = this.params;
    const atlas = atlasFor(manifest, ROOM, palette);
    if (!atlas) return;
    if (!this.loaded.has(atlas.key)) {
      await new Promise<void>((resolve) => {
        this.loadAtlas(atlas.key, atlas.json, root);
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      });
    }
    this.palette = palette;
    for (const { image, id } of this.zoned) {
      image.setTexture(atlasKeyOf(atlas.key), frameName(ROOM, id, palette));
    }
  }

  /** Read-back check of the grid estimate against the pixels of each stain. */
  measureStains(): Promise<{ id: string; grid: number; pixels: number }[]> {
    return Promise.all(
      this.stains.map(async (s) => ({
        id: s.id,
        grid: s.grid.progress,
        pixels: await s.measure(),
      })),
    );
  }

  stats(): SpikeStats {
    return {
      fps: this.game.loop.actualFps,
      stains: this.stains.map((s) => ({ id: s.id, progress: s.grid.progress })),
      palette: this.palette,
      curtain: this.curtain,
      brush: this.brush,
    };
  }
}
