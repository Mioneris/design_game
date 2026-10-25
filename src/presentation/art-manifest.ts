/** Shape of `art/manifest.json` written by tools/build-art, plus lookups shared by the game, the gallery and the spike. */
export interface ArtPalette {
  id: string;
  name: string;
  ad: boolean;
}

export interface ArtPage {
  file: string;
  bytes: number;
  width: number;
  height: number;
}

export interface ArtAtlas {
  key: string;
  room: string;
  /** Lazy atlases live in `lazy/art/` and are loaded on demand. */
  lazy: boolean;
  /** Multiatlas JSON, a path relative to the site root. */
  json: string;
  pages: ArtPage[];
  frames: number;
  palettes: string[];
  bytes: number;
}

export type ArtState = 'before' | 'after' | 'both';

export interface ArtAsset {
  state: ArtState;
  layer: 'slab' | 'floor' | 'wall' | 'wall-decor' | 'floor-decal' | 'object' | 'fx';
  zone: string | null;
  order: number;
  sortKey: number;
  /** Texture size at scale 1 (base pixels). */
  size: [number, number];
  /** Where the anchor sits inside the picture, base pixels. */
  anchor: [number, number];
  place: { u: number; v: number; z: number };
  plane: 'R' | 'L' | null;
  footprint: { du: number; dv: number };
  animation: { type: string; pivot: string } | null;
  interaction:
    | { type: 'drag'; task: string }
    | { type: 'erase'; task: string; hit: [number, number][] }
    | null;
}

export interface ArtRoom {
  startup: boolean;
  assets: Record<string, ArtAsset>;
}

export interface ArtManifest {
  version: 1;
  textureScale: number;
  palettes: ArtPalette[];
  defaultPalette: string;
  rooms: Record<string, ArtRoom>;
  /** Atlases the game loads. */
  atlases: ArtAtlas[];
  /** Every asset in every palette; present in dev and preview builds only. */
  gallery?: ArtAtlas[];
}

/** Frame name in the atlas, e.g. "living/sofa@loft". */
export function frameName(room: string, assetId: string, paletteId: string): string {
  return `${room}/${assetId}@${paletteId}`;
}

/** Zone items of the "after" state take the chosen palette; everything else is drawn in the default one. */
export function variesByPalette(asset: ArtAsset): boolean {
  return asset.zone !== null && asset.state !== 'before';
}

export function paletteFor(manifest: ArtManifest, asset: ArtAsset, requested: string): string {
  return variesByPalette(asset) ? requested : manifest.defaultPalette;
}

/** Atlas that holds `paletteId` frames of `room` among the game atlases. */
export function atlasFor(
  manifest: ArtManifest,
  room: string,
  paletteId: string,
): ArtAtlas | undefined {
  return manifest.atlases.find((a) => a.room === room && a.palettes.includes(paletteId));
}

/** `root` is the URL of the site root (where index.html lives); art paths are relative to it. */
export async function fetchManifest(root: URL): Promise<ArtManifest> {
  const response = await fetch(new URL('art/manifest.json', root));
  if (!response.ok) throw new Error(`art manifest: ${response.status} ${await response.text()}`);
  return (await response.json()) as ArtManifest;
}
