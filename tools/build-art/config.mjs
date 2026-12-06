// Art pipeline settings (T6). Values that belong to the art style live in art/STYLE.md, not here.
import { join } from 'node:path';

export const ART_SRC_DIR = 'art/src';
export const PALETTES_DIR = 'art/palettes';
/** Premium recipe palettes (STYLE §13.8): a subfolder, so the shared palettes are read without recursion. */
export const PREMIUM_PALETTES_DIR = join(PALETTES_DIR, 'premium');
export const TOKENS_FILE = 'art/palettes/tokens.json';
export const CACHE_DIR = join('.cache', 'art');

/** UI and portraits are drawn at 2x of the 360x640 base (T9): the canvas is 2x and they are never zoomed. */
export const TEXTURE_SCALE = 2;

/**
 * Room atlases are drawn at (canvas zoom x highest room camera scale), rounded up (TZ, UI/UX →
 * Комната): the camera zooms the room, and a texture below that would blur. Both numbers are
 * copies of `RENDER_ZOOM` (src/presentation/layout.ts) and `CAMERA_SCALE_CAP`
 * (src/application/feel.ts); tests/room-camera-scale.test.ts keeps them equal.
 */
export const RENDER_ZOOM = 2;
export const ROOM_MAX_CAMERA_SCALE = 2;
export const ROOM_TEXTURE_SCALE = Math.ceil(RENDER_ZOOM * ROOM_MAX_CAMERA_SCALE);

/** Art rooms that are not rooms of the house: they keep TEXTURE_SCALE. */
export const FLAT_ROOMS = ['ui', 'portraits', 'hub'];

/**
 * A room folder may hold its own `palettes/` (tokens.json and one file per palette): the room is
 * then built with them instead of art/palettes. The hub does: house palettes are a separate axis,
 * not room styles (STYLE §14).
 */
export const ROOM_PALETTES_DIR = 'palettes';

/** Raster scale of an art room (every frame of its atlases shares it). */
export const textureScaleOf = (room) =>
  FLAT_ROOMS.includes(room) ? TEXTURE_SCALE : ROOM_TEXTURE_SCALE;

/** Colours that are literals, not tokens (STYLE §5). */
export const LITERAL_COLORS = ['#ffffff'];

/**
 * Companions of a zone that the art files leave without one (`zone: null` in the meta) or tie to a
 * zone the room does not have (`rug`). STYLE §15.1 lists them as companions of a key zone, so the
 * game draws them with it: the manifest gets the zone from here (art/ is the headquarters', T19).
 */
export const COMPANION_ZONES = {
  kitchen: { fridge: 'cabinets', kettle: 'cabinets', 'fruit-bowl': 'table' },
  bedroom: { 'frame-over-bed': 'bed', 'rug-bed': 'bed' },
  bathroom: { toilet: 'sink', 'rug-bath': 'bath' },
};

/** Palette used for assets that do not change with the player's choice (non-zone items, "before" layer). */
export const DEFAULT_PALETTE = 'scandi';

/** Order in which palettes are listed (STYLE §5). */
export const PALETTE_ORDER = [
  'scandi',
  'loft',
  'boho',
  'premium-gold',
  'premium-emerald',
  'premium-rose',
  'premium-midnight',
];

/**
 * Rooms with palettes of their own whose palettes are not all needed at once: the room atlas holds
 * the default palette, every other palette is an atlas of its own (`<room>-<palette>`, lazy) that
 * the game loads when a house in that palette comes up. The hub: six facade palettes, one house
 * on show at a time (STYLE §14.7). The rooms of the house (Р7): the loft and boho looks are loaded
 * when an order shows them (open, trial or chosen); a closed card is a lock without a picture, so the
 * first order (scandi) starts with the scandi part of its room only.
 */
export const PALETTE_ATLAS_ROOMS = ['hub', 'living', 'kitchen', 'bedroom', 'bathroom'];

/**
 * World themes (STYLE §17): `art/src/<room>/themes/<theme>/<facade>.json` plus `decor-*.svg`. A
 * theme palette is built as an atlas of its own, `<room>-<theme>-<facade>` (lazy): the whole scene
 * in that palette, the decor of the theme and the gift included.
 */
export const THEMES_DIR = 'themes';

/** Hub pieces a theme does not recolour (STYLE §17.1: interface icons): they stay in the startup atlas. */
export const THEME_UNTHEMED = ['icon-house', 'order-mark'];

/**
 * Rooms whose atlas is needed on every start; every other room is lazy (dist/lazy/). Р7: no room of
 * the house is here: the preload takes the one room the game opens into (the bathroom of the first
 * order, or the room of the order in progress), a start on the hub takes none.
 */
export const STARTUP_ROOMS = ['ui', 'portraits', 'hub'];

/**
 * Hair colours (STYLE §12): portrait parts that use the `hairc` material are built once per
 * colour, the frame is `<part>@<colour>` (e.g. `portraits/hair-5@hair3`). The colour is a field
 * of the client; the part's source stays the same.
 */
export const HAIR_MATERIAL = 'hairc';
export const HAIR_COLORS = ['hair1', 'hair2', 'hair3', 'hair4', 'hair5', 'hair6'];

/** Packer options; page size 2048 is safe on old mobile GPUs. */
export const PACK_OPTIONS = {
  width: 2048,
  height: 2048,
  padding: 2,
  // Extrude keeps edges clean when the camera samples the atlas at a non-integer ratio; the border
  // itself is drawn by atlas.mjs (`extrudeFrames`), the packer draws it wrong.
  extrude: 1,
  allowRotation: false,
  allowTrim: true,
  detectIdentical: true,
  removeFileExtension: true,
  prependFolderName: true,
  exporter: 'Phaser3',
  textureFormat: 'png',
  // MaxRectsBin always fills the page to 2048; MaxRectsPacker shrinks the page to the content.
  packer: 'MaxRectsPacker',
};

/**
 * Atlases whose frames are packed untrimmed: Phaser's NineSlice does not support trimmed frames
 * (the slices would shift by the trimmed rows), and the UI kit is stretched with NineSlice.
 * They are also packed without extrude: for an untrimmed frame whose edge rows are transparent
 * the packer extrudes opaque pixels outside the frame, which shows as a thin box around the piece
 * when it is drawn at a fractional scale (measured on `btn-done`).
 */
export const UNTRIMMED_ATLASES = ['ui'];

/** Packer options for one atlas. */
export const packOptionsFor = (atlasKey) =>
  UNTRIMMED_ATLASES.includes(atlasKey)
    ? { ...PACK_OPTIONS, allowTrim: false, extrude: 0 }
    : PACK_OPTIONS;

/** sharp WebP settings; chosen by measurement, see reports/F3.md. */
export const WEBP_OPTIONS = { lossless: true, effort: 6 };

/** SVG constraints from STYLE §3 and §6. */
export const ALLOWED_TAGS = new Set(['svg', 'path', 'ellipse']);
export const FORBIDDEN_ATTRS = [
  'transform',
  'style',
  'class',
  'href',
  'xlink:href',
  'filter',
  'clip-path',
  'mask',
  'vector-effect',
];

/** Bump when the output format changes without a source change, to drop stale cache entries. */
export const PIPELINE_VERSION = 1;
