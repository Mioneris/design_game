import type Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { ParcelsConfig } from '../application/parcel-kind';
import { AssetLoader } from './asset-loader';
import {
  atlasFor,
  atlasTextureKey,
  frameName,
  originOf,
  textureScaleOf,
  type ArtManifest,
} from './art-manifest';
import type { EraseStainSpec } from './erase-stain';
import type { GameContext } from './game-context';

/** The art room of the packaging (`art/src/packaging/`), in the lazy atlas of the same name. */
export const PACKAGING_ROOM = 'packaging';

/**
 * The pictures of the packaging (STYLE §15.2) as images that share one origin: the anchor of
 * every piece is the same point (the back corner of the footprint), so pieces laid at one place
 * compose a parcel. The atlas is lazy: `atlasKey` is what to ask the loader for.
 */
export class ParcelArt {
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly manifest: ArtManifest,
    private readonly room = PACKAGING_ROOM,
  ) {}

  /** The atlas to load before a parcel is shown; undefined when the manifest has none. */
  get atlasKey(): string | undefined {
    return atlasFor(this.manifest, this.room, this.manifest.defaultPalette)?.key;
  }

  private frame(id: string): string {
    return frameName(this.room, id, this.manifest.defaultPalette);
  }

  private texture(): string {
    const atlas = atlasFor(this.manifest, this.room, this.manifest.defaultPalette);
    if (!atlas) throw new Error(`no atlas for "${this.room}"`);
    return atlasTextureKey(atlas.key);
  }

  private asset(id: string) {
    const asset = this.manifest.rooms[this.room]?.assets[id];
    if (!asset) throw new Error(`no packaging asset "${id}"`);
    return asset;
  }

  /** The piece as an image at (0, 0) of whatever container it goes into. */
  image(id: string): Phaser.GameObjects.Image {
    const origin = originOf(this.asset(id));
    return this.scene.add
      .image(0, 0, this.texture(), this.frame(id))
      .setOrigin(origin.x, origin.y)
      .setScale(1 / textureScaleOf(this.manifest, this.room));
  }

  /** The same image, showing another piece. */
  show(image: Phaser.GameObjects.Image, id: string): void {
    const origin = originOf(this.asset(id));
    image.setTexture(this.texture(), this.frame(id)).setOrigin(origin.x, origin.y);
  }

  /** What `EraseStain` needs to make the piece erasable, laid at (0, 0) of its container. */
  stain(id: string): EraseStainSpec {
    const asset = this.asset(id);
    const hit = asset.interaction?.type === 'erase' ? asset.interaction.hit : null;
    if (!hit) throw new Error(`packaging asset "${id}" is not erasable`);
    return {
      id,
      hit: hit.map(([x, y]): [number, number] => [x, y]),
      size: asset.size,
      anchor: asset.anchor,
      at: { x: 0, y: 0 },
      atlasKey: this.texture(),
      frame: this.frame(id),
      textureScale: textureScaleOf(this.manifest, this.room),
    };
  }
}

/** What the catalog sheet needs to unpack a purchase: the art, the packaging table and a way to load the atlas. */
export interface CatalogParcels {
  readonly art: ParcelArt;
  readonly config: ParcelsConfig;
  readonly feel: FeelSettings;
  /** The packaging atlas is in memory. */
  has(): boolean;
  /** Loads it (it is lazy); false when it cannot be had, and the purchase then goes without a parcel. */
  ensure(): Promise<boolean>;
}

export function catalogParcels(scene: Phaser.Scene, context: GameContext): CatalogParcels {
  const art = new ParcelArt(scene, context.manifest);
  const loader = new AssetLoader(scene, context.manifest, context.root);
  const key = art.atlasKey;
  return {
    art,
    config: context.parcels,
    feel: context.feel,
    has: () => key !== undefined && loader.has(key),
    ensure: async () => {
      if (key === undefined) return false;
      try {
        await loader.ensure([key]);
        return true;
      } catch (error) {
        console.error(error);
        return false;
      }
    },
  };
}
