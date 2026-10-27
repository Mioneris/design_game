import type { Recipe, Zone } from '../domain/content';
import { recipePartFiles } from '../domain/recipe';
import {
  atlasFor,
  frameName,
  originOf,
  textureScaleOf,
  type ArtAsset,
  type ArtManifest,
  type DrawOrder,
} from './art-manifest';

/** One sprite of the plan: where to find the frame and how to hang it on the item's anchor. */
export interface SpritePlan {
  readonly assetId: string;
  readonly atlas: string;
  readonly frame: string;
  /** Sprite origin as a 0..1 fraction of the frame. */
  readonly origin: { readonly x: number; readonly y: number };
  readonly animation: ArtAsset['animation'];
  /** Frame size (base px) and where the anchor sits in it: for bounds and for the sway pivot. */
  readonly size: readonly [number, number];
  readonly anchor: readonly [number, number];
  /** Raster scale of the frame's atlas: the sprite is shown at 1 / this. */
  readonly textureScale: number;
}

/**
 * Where an animated sprite turns: the origin (0..1 of the frame) at the animation's pivot and the
 * sprite's position against the item's anchor (base px). Phaser rotates and scales about the
 * origin, so a sway from the top or the bottom edge moves the origin there and shifts the sprite
 * by the same amount, which leaves the picture where it was drawn.
 */
export function pivotOf(sprite: Pick<SpritePlan, 'animation' | 'size' | 'anchor'>): {
  origin: { x: number; y: number };
  dx: number;
  dy: number;
} {
  const [w, h] = sprite.size;
  const [ax, ay] = sprite.anchor;
  const pivot = sprite.animation?.pivot;
  const origin =
    pivot === 'top'
      ? { x: 0.5, y: 0 }
      : pivot === 'bottom'
        ? { x: 0.5, y: 1 }
        : pivot === 'center'
          ? { x: 0.5, y: 0.5 }
          : { x: ax / w, y: ay / h };
  return { origin, dx: origin.x * w - ax, dy: origin.y * h - ay };
}

/** Glow of a lit item (STYLE §13.3): concentric ellipses around the lamp shade, drawn by the game. */
export interface GlowPlan {
  /** Centre against the item's anchor, base px. */
  readonly dx: number;
  readonly dy: number;
  readonly color: string;
  readonly rings: readonly { readonly radius: number; readonly alpha: number }[];
}

/** An assembled item: the sprites share one anchor `place`, the container sorts as a whole. */
export interface ItemPlan extends DrawOrder {
  readonly id: string;
  readonly place: ArtAsset['place'];
  /** Sprites in drawing order (`slotOrder`). */
  readonly sprites: readonly SpritePlan[];
  readonly glow: GlowPlan | null;
}

/** STYLE §13.3: radii (px) and opacity of the three glow rings, outer to inner. */
export const GLOW_RINGS = [
  { radius: 38, alpha: 0.1 },
  { radius: 26, alpha: 0.14 },
  { radius: 15, alpha: 0.2 },
] as const;

export class ArtPlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArtPlanError';
  }
}

export function spriteOf(
  manifest: ArtManifest,
  room: string,
  assetId: string,
  asset: ArtAsset,
  paletteId: string,
): SpritePlan {
  const atlas = atlasFor(manifest, room, paletteId, asset.zone);
  if (!atlas)
    throw new ArtPlanError(
      `no atlas of ${room} holds the palette "${paletteId}" for zone "${asset.zone}"`,
    );
  return {
    assetId,
    atlas: atlas.key,
    frame: frameName(room, assetId, paletteId),
    origin: originOf(asset),
    animation: asset.animation,
    size: asset.size,
    anchor: asset.anchor,
    textureScale: textureScaleOf(manifest, room),
  };
}

function glowOf(
  manifest: ArtManifest,
  paletteId: string,
  parts: readonly { slot: string; asset: ArtAsset }[],
): GlowPlan {
  const point = (slot: string, name: string): number => {
    const value = parts.find((p) => p.slot === slot)?.asset.provides?.[name];
    if (value === undefined) throw new ArtPlanError(`glow: slot "${slot}" provides no "${name}"`);
    return value;
  };
  const palette = manifest.palettes.find((p) => p.id === paletteId);
  if (!palette) throw new ArtPlanError(`unknown palette "${paletteId}"`);
  return {
    dx: point('stem', 'shadeDX'),
    dy: -point('stem', 'shadeDZ') + point('shade', 'glowDY'),
    color: palette.glow,
    rings: GLOW_RINGS,
  };
}

/**
 * The item a recipe makes in a palette: its parts in `slotOrder`, one anchor, and the glow when the
 * zone lights up. Pure: reads the manifest only, so the gallery and the scene draw the same thing.
 * Throws `ArtPlanError` when the art lacks a part; tools/validate-content catches this at build.
 */
export function planItem(
  manifest: ArtManifest,
  zone: Zone,
  recipe: Recipe,
  paletteId: string,
): ItemPlan {
  const room = recipe.roomTypeId;
  const assets = manifest.rooms[room]?.assets;
  if (!assets) throw new ArtPlanError(`no art room "${room}"`);
  const parts = recipePartFiles(zone, recipe).map((file) => {
    const asset = assets[file.assetId];
    if (!asset) throw new ArtPlanError(`${recipe.id}: no asset "${file.assetId}" in ${room}`);
    if (asset.kind !== 'part' || asset.slotOrder === null) {
      throw new ArtPlanError(`${recipe.id}: "${file.assetId}" is not a part`);
    }
    return { ...file, asset, slotOrder: asset.slotOrder };
  });
  const [first] = parts;
  if (!first) throw new ArtPlanError(`${recipe.id}: the recipe has no parts`);
  parts.sort((a, b) => a.slotOrder - b.slotOrder);
  return {
    id: recipe.id,
    layer: first.asset.layer,
    order: Math.min(...parts.map((p) => p.asset.order)),
    sortKey: first.asset.sortKey,
    z: first.asset.place.z,
    place: first.asset.place,
    sprites: parts.map((p) => spriteOf(manifest, room, p.assetId, p.asset, paletteId)),
    glow: zone.glow ? glowOf(manifest, paletteId, parts) : null,
  };
}

/**
 * Zone companions (STYLE §13.6): assets of the zone that are not parts (the shared floor and wall
 * bases, the pouf, the small plant, the sunbeam). They are drawn with any variant of the zone, in
 * the palette of the chosen variant, each sorted on its own. `fx` assets are left out: the game
 * draws those (the glow).
 */
export function planCompanions(
  manifest: ArtManifest,
  roomTypeId: string,
  zoneId: string,
  paletteId: string,
): ItemPlan[] {
  const assets = manifest.rooms[roomTypeId]?.assets ?? {};
  return Object.entries(assets)
    .filter(
      ([, a]) => a.zone === zoneId && a.kind === null && a.state !== 'before' && a.layer !== 'fx',
    )
    .map(([id, asset]) => itemOfAsset(manifest, roomTypeId, id, asset, paletteId));
}

/**
 * Things in the room that follow no zone (window, picture, shelf, table, cat): always there, in the
 * default palette, each sorted on its own.
 */
export function planScenery(manifest: ArtManifest, roomTypeId: string): ItemPlan[] {
  const assets = manifest.rooms[roomTypeId]?.assets ?? {};
  return Object.entries(assets)
    .filter(([, a]) => a.zone === null && a.state !== 'before' && a.layer !== 'fx')
    .map(([id, asset]) => itemOfAsset(manifest, roomTypeId, id, asset, manifest.defaultPalette));
}

/**
 * The bare shell of a zone nobody has furnished yet: only its structural companions (the slab, the
 * floor and the wall bases) in the default palette. Pouf, small plant and sunbeam wait for a variant.
 */
export function planShell(manifest: ArtManifest, roomTypeId: string, zoneId: string): ItemPlan[] {
  return planCompanions(manifest, roomTypeId, zoneId, manifest.defaultPalette).filter(
    (plan) => plan.layer === 'slab' || plan.layer === 'floor' || plan.layer === 'wall',
  );
}

export function itemOfAsset(
  manifest: ArtManifest,
  room: string,
  id: string,
  asset: ArtAsset,
  paletteId: string,
): ItemPlan {
  return {
    id,
    layer: asset.layer,
    order: asset.order,
    sortKey: asset.sortKey,
    z: asset.place.z,
    place: asset.place,
    sprites: [spriteOf(manifest, room, id, asset, paletteId)],
    glow: null,
  };
}
