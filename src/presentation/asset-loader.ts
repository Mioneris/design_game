import Phaser from 'phaser';
import { atlasTextureKey, type ArtAtlas, type ArtManifest } from './art-manifest';

/** Queues an atlas on a loader; paths in the manifest are relative to the site root. */
export function queueAtlas(loader: Phaser.Loader.LoaderPlugin, atlas: ArtAtlas, root: URL): void {
  const url = new URL(atlas.json, root);
  loader.multiatlas(atlasTextureKey(atlas.key), url.href, new URL('.', url).href);
}

/** Atlases the game loads at start (everything not lazy). */
export function startupAtlases(manifest: ArtManifest): ArtAtlas[] {
  return manifest.atlases.filter((atlas) => !atlas.lazy);
}

/** Loads lazy atlases (`living-premium`) on demand, once each. */
export class AssetLoader {
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly manifest: ArtManifest,
    private readonly root: URL,
  ) {}

  has(key: string): boolean {
    return this.scene.textures.exists(atlasTextureKey(key));
  }

  /** Resolves when every atlas in `keys` is in the texture manager; rejects if one failed to load. */
  ensure(keys: Iterable<string>): Promise<void> {
    const missing = [...new Set(keys)]
      .filter((key) => !this.has(key))
      .map((key) => {
        const atlas = this.manifest.atlases.find((a) => a.key === key);
        if (!atlas) throw new Error(`unknown atlas "${key}"`);
        return atlas;
      });
    if (missing.length === 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const { load } = this.scene;
      // COMPLETE also comes when files failed (LoaderPlugin): judge by the failed count.
      load.once(Phaser.Loader.Events.COMPLETE, (_loader: unknown, _ok: number, failed: number) => {
        if (failed > 0 || missing.some((atlas) => !this.has(atlas.key))) {
          reject(new Error(`atlas load failed: ${missing.map((a) => a.key).join(', ')}`));
        } else resolve();
      });
      for (const atlas of missing) queueAtlas(load, atlas, this.root);
      load.start();
    });
  }
}
