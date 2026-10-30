import type { Appearance } from '../domain/appearance';
import type { Emotion } from '../domain/ids';
import {
  atlasFor,
  frameName,
  originOf,
  textureScaleOf,
  type ArtAsset,
  type ArtManifest,
} from './art-manifest';
import { ArtPlanError } from './item-plan';

export interface PortraitSprite {
  readonly assetId: string;
  readonly atlas: string;
  readonly frame: string;
  readonly origin: { readonly x: number; readonly y: number };
  readonly sortKey: number;
  /** Raster scale of the frame's atlas: the sprite is shown at 1 / this. */
  readonly textureScale: number;
}

/** Sprites bottom to top; every part shares the face centre, so all go to the same point. */
export interface PortraitPlan {
  readonly sprites: readonly PortraitSprite[];
}

/**
 * The inner cut-out of `ui/portrait-ring` around the face centre, base px (art/src/ui/portrait-ring.svg,
 * the second sub-path; a test keeps the two together). The portrait is clipped to it.
 */
export const PORTRAIT_WINDOW = { left: -51, top: -43, right: 51, bottom: 67, radius: 15 } as const;

/**
 * The parts inside the ring are drawn this much smaller about the face centre, so a pompom, a bun
 * or a hat fits the window whole (decided by Ильяс 30.10.2026, reports/F12-avatar-tray.md).
 */
export const PORTRAIT_PARTS_SCALE = 0.85;

const ROOM = 'portraits';
const UI_ROOM = 'ui';
/** STYLE §12: the blush is shown only on the happy faces. */
const BLUSH_EMOTIONS: readonly Emotion[] = ['happy', 'delighted'];

/** Content ids are snake_case (`skin_1`), art files kebab-case (`skin-1`). */
export const artIdOf = (contentId: string): string => contentId.replace(/_/g, '-');

/**
 * The portrait of a look with an emotion (STYLE §12): back frame, hair back layer, skin, outfit,
 * face, accessories and hair, ordered by the parts' own `sortKey`, then the ring on top. Frames of
 * hair-coloured parts are the ones in the client's hair colour.
 */
export function planPortrait(
  manifest: ArtManifest,
  look: Appearance,
  emotion: Emotion,
  options: { frame?: boolean } = {},
): PortraitPlan {
  const assets = manifest.rooms[ROOM]?.assets;
  if (!assets) throw new ArtPlanError(`no art room "${ROOM}"`);

  const sprite = (room: string, id: string, asset: ArtAsset): PortraitSprite => {
    // A hair-coloured part exists in its colours only; everything else in the default palette.
    const variant = asset.colorways ? look.hairColor : manifest.defaultPalette;
    if (asset.colorways && !asset.colorways.includes(variant)) {
      throw new ArtPlanError(`${id}: no hair colour "${variant}"`);
    }
    const atlas = atlasFor(manifest, room, variant);
    if (!atlas) throw new ArtPlanError(`no atlas of ${room} holds "${variant}"`);
    return {
      assetId: id,
      atlas: atlas.key,
      frame: frameName(room, id, variant),
      origin: originOf(asset),
      sortKey: asset.sortKey,
      textureScale: textureScaleOf(manifest, room),
    };
  };
  const part = (id: string): PortraitSprite => {
    const asset = assets[id];
    if (!asset) throw new ArtPlanError(`no portrait part "${id}"`);
    return sprite(ROOM, id, asset);
  };

  const hair = artIdOf(look.hair);
  const ids = [
    artIdOf(look.skin),
    artIdOf(look.outfit),
    `eyes-${emotion}`,
    `brows-${emotion}`,
    `mouth-${emotion}`,
    hair,
    ...(assets[`${hair}-back`] ? [`${hair}-back`] : []),
    ...(BLUSH_EMOTIONS.includes(emotion) ? ['blush'] : []),
    ...look.accessories.map(artIdOf),
  ];
  const sprites = ids.map(part).sort((a, b) => a.sortKey - b.sortKey);

  if (options.frame === false) return { sprites };
  const frameAsset = (id: string): PortraitSprite => {
    const asset = manifest.rooms[UI_ROOM]?.assets[id];
    if (!asset) throw new ArtPlanError(`no ui piece "${id}"`);
    return sprite(UI_ROOM, id, asset);
  };
  return { sprites: [frameAsset('portrait-back'), ...sprites, frameAsset('portrait-ring')] };
}
