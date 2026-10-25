import type { ArtAtlas } from '../presentation/art-manifest';

export interface GalleryFrame {
  image: HTMLImageElement;
  /** Rectangle on the atlas page, texture pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where the trimmed rectangle sits inside the untrimmed picture, texture pixels. */
  offsetX: number;
  offsetY: number;
  sourceW: number;
  sourceH: number;
  atlas: string;
  page: number;
}

interface AtlasJson {
  textures: {
    image: string;
    frames: {
      filename: string;
      frame: { x: number; y: number; w: number; h: number };
      spriteSourceSize: { x: number; y: number };
      sourceSize: { w: number; h: number };
    }[];
  }[];
}

function loadImage(url: URL): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`cannot load ${url.pathname}`));
    image.src = url.href;
  });
}

/** Reads the multiatlas JSON the same way Phaser does and returns frames by name. */
export async function loadFrames(
  root: URL,
  atlases: ArtAtlas[],
): Promise<Map<string, GalleryFrame>> {
  const frames = new Map<string, GalleryFrame>();
  for (const atlas of atlases) {
    const jsonUrl = new URL(atlas.json, root);
    const json = (await (await fetch(jsonUrl)).json()) as AtlasJson;
    for (const [page, texture] of json.textures.entries()) {
      const image = await loadImage(new URL(texture.image, jsonUrl));
      for (const f of texture.frames) {
        frames.set(f.filename, {
          image,
          x: f.frame.x,
          y: f.frame.y,
          w: f.frame.w,
          h: f.frame.h,
          offsetX: f.spriteSourceSize.x,
          offsetY: f.spriteSourceSize.y,
          sourceW: f.sourceSize.w,
          sourceH: f.sourceSize.h,
          atlas: atlas.key,
          page,
        });
      }
    }
  }
  return frames;
}
