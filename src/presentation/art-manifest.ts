/** Shape of `art/manifest.json` written by tools/build-art, plus lookups shared by the game, the gallery and the spike. */
export interface ArtPalette {
  id: string;
  name: string;
  ad: boolean;
  /** One of the four palettes of the premium recipes (STYLE §13.8), built for rooms that have those. */
  recipe: boolean;
  /** Base colour of the `glow` material: the lamp's glow is drawn by the game (STYLE §13.3). */
  glow: string;
  /** Base colours of the floor, the walls and the main fabric (the catalog's samples, Р8d). */
  swatches?: string[];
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
  /** Zone of a premium recipe atlas (one per palette and zone); empty for an atlas that serves every zone. */
  zones: string[];
  bytes: number;
}

export type ArtState = 'before' | 'after' | 'both';

/** `part`: furniture detail (STYLE §13); `portrait-part`: portrait piece (§12); `ui`: UI kit piece. */
export type ArtKind = 'part' | 'portrait-part' | 'ui';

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
    | { type: 'tap'; task: string }
    | { type: 'erase'; task: string; hit: [number, number][] }
    | null;
  kind: ArtKind | null;
  /** Slot of a furniture part (`legs`, `pattern`), kind of a portrait or UI piece (`hair`, `button`). */
  part: string | null;
  /** Style a furniture part belongs to (`scandi`…`premium`); the part is built in that palette only. */
  style: string | null;
  /** Drawing order of a part inside its item. */
  slotOrder: number | null;
  pass: 'back' | 'front' | null;
  /** Premium recipe part (STYLE §13.8): `style` is the client's style, `recipe` is `pa` or `pb`. */
  premium: boolean;
  /** `pa`/`pb` premium, `b` recipe B, `a` with `variant` a second form of recipe A (§13.9). */
  recipe: string | null;
  variant: number | null;
  /** Attachment points a part declares for the parts after it (STYLE §13.3). */
  provides: Record<string, number> | null;
  emotion: string | null;
  /** [left, top, right, bottom] in base px for stretchable UI pieces. */
  nineSlice: [number, number, number, number] | null;
  /** Hair colours the part is built in (`hair1`…`hair6`) instead of a palette; null otherwise. */
  colorways: string[] | null;
  /** Attachment points of a house part (STYLE §14): name -> [x, y] against the anchor, base px. */
  points: Record<string, [number, number]> | null;
  /** House part (STYLE §14.2): form (`arch`), body it is drawn for (`wing`), side of the chimney (`f` | `r`). */
  form: string | null;
  body: string | null;
  seat: 'f' | 'r' | null;
  /** What a chimney sits on (`chimney`: the point of the roof). */
  attach: string | null;
  /** Curtain style a finished window shows (`window-done-<look>`). */
  look: string | null;
  /** The hub piece is recoloured by a world theme (STYLE §17); a theme's decor piece is too. */
  themed?: boolean;
  /** Theme a decor piece belongs to; null for the rest. */
  theme?: string | null;
}

/** A world theme of a room (STYLE §17): a palette per facade, and its decor pieces. */
export interface ArtTheme {
  /** Palette ids `<theme>-<facade>`; each is an atlas `<room>-<id>`. */
  palettes: string[];
  decor: string[];
  /** Colour of the ground behind the scene (`field`) and of the veil (the lit window, `glasslit`). */
  field: string;
  veil: string;
}

export interface ArtRoom {
  startup: boolean;
  /** Raster scale of the room's atlases against the base px (room art is finer, for the camera zoom). */
  textureScale: number;
  /** Rooms with palettes of their own (the hub: house palettes) list them; the others use the manifest's. */
  palettes?: string[];
  defaultPalette?: string;
  /** World themes by id (the hub); day is not among them, it is the room's own palettes. */
  themes?: Record<string, ArtTheme>;
  assets: Record<string, ArtAsset>;
}

export interface ArtManifest {
  version: 1;
  palettes: ArtPalette[];
  defaultPalette: string;
  rooms: Record<string, ArtRoom>;
  /** Atlases the game loads. */
  atlases: ArtAtlas[];
  /** Every asset in every palette; present in dev and preview builds only. */
  gallery?: ArtAtlas[];
}

/** Raster scale of an art room's atlases: a sprite of it is shown at 1 / this. */
export function textureScaleOf(manifest: ArtManifest, room: string): number {
  const scale = manifest.rooms[room]?.textureScale;
  if (scale === undefined) throw new Error(`no art room "${room}"`);
  return scale;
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

/** Default palette of a room: its own when it has palettes of its own (the hub), else the manifest's. */
export function defaultPaletteOf(manifest: ArtManifest, room: string): string {
  return manifest.rooms[room]?.defaultPalette ?? manifest.defaultPalette;
}

/**
 * `paletteFor` that knows the room: a room with palettes of its own only offers those, so a
 * palette it does not have falls back to its default.
 */
export function paletteInRoom(
  manifest: ArtManifest,
  room: string,
  asset: ArtAsset,
  requested: string,
): string {
  const fallback = defaultPaletteOf(manifest, room);
  if (!variesByPalette(asset)) return fallback;
  const own = manifest.rooms[room]?.palettes;
  return own && !own.includes(requested) ? fallback : requested;
}

/**
 * Atlas that holds `paletteId` frames of `room` among the game atlases. Premium recipe atlases are
 * split by zone, so `zone` picks the one of the item; an atlas without zones serves every zone.
 */
export function atlasFor(
  manifest: ArtManifest,
  room: string,
  paletteId: string,
  zone?: string | null,
): ArtAtlas | undefined {
  return manifest.atlases.find(
    (a) =>
      a.room === room &&
      a.palettes.includes(paletteId) &&
      (a.zones.length === 0 || zone == null || a.zones.includes(zone)),
  );
}

/** `root` is the URL of the site root (where index.html lives); art paths are relative to it. */
export async function fetchManifest(root: URL): Promise<ArtManifest> {
  const response = await fetch(new URL('art/manifest.json', root));
  if (!response.ok) throw new Error(`art manifest: ${response.status} ${await response.text()}`);
  return (await response.json()) as ArtManifest;
}

/** STYLE §8: bottom-to-top draw order of layers. */
export const LAYER_ORDER: readonly ArtAsset['layer'][] = [
  'slab',
  'floor',
  'wall',
  'wall-decor',
  'floor-decal',
  'object',
  'fx',
];

/** The three things the room sorts by (STYLE §8, T7): layer, then `order` or `sortKey` and z. */
export interface DrawOrder {
  layer: ArtAsset['layer'];
  order: number;
  sortKey: number;
  z: number;
}

/** Layer, then `order` inside flat layers, `sortKey` and then z inside `object`. */
export function compareDrawOrder(a: DrawOrder, b: DrawOrder): number {
  return (
    LAYER_ORDER.indexOf(a.layer) - LAYER_ORDER.indexOf(b.layer) ||
    (a.layer === 'object' ? a.sortKey - b.sortKey || a.z - b.z : a.order - b.order)
  );
}

/** Phaser texture key of an atlas (the key under which the loader registers it). */
export const atlasTextureKey = (atlasKey: string): string => `atlas:${atlasKey}`;

/** Where the sprite origin sits for the manifest anchor: a 0..1 fraction of the frame. */
export function originOf(asset: Pick<ArtAsset, 'anchor' | 'size'>): { x: number; y: number } {
  return { x: asset.anchor[0] / asset.size[0], y: asset.anchor[1] / asset.size[1] };
}
