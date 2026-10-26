import type { HubLayout } from '../application/hub-layout';
import { paletteInRoom, type ArtAsset, type ArtManifest } from './art-manifest';
import { ArtPlanError, spriteOf, type SpritePlan } from './item-plan';
import { projectOffset } from './iso';

export const HUB_ROOM = 'hub';

/** Width of the repeating background tiles (sky, hills), base px. */
export const BACKGROUND_TILE_WIDTH = 360;

export type HubWindowState = 'closed' | 'open' | 'done';

export interface HubWindowView {
  readonly state: HubWindowState;
  /** Palette of the curtains of a finished room (`scandi`…`premium`); null for the other states. */
  readonly look: string | null;
}

/** What the hub shows of the game: the palette of the house and the state of its windows. */
export interface HubDisplay {
  readonly facadePalette: string;
  /** One entry per room slot of the house, in slot order; slots past the list stay closed. */
  readonly windows: readonly HubWindowView[];
  /** Flowers at the porch: a room of the house is done. */
  readonly flowers: boolean;
  /** The window that carries the badge of the order (slot index), or none. */
  readonly markSlot: number | null;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A sprite of the hub with its place in the 360 x 640 base (the sprite's origin lands on x, y). */
export interface HubSprite extends SpritePlan {
  readonly x: number;
  readonly y: number;
}

export interface HubPlan {
  /** One tile of the background per layout entry; the scene repeats them sideways. */
  readonly background: readonly HubSprite[];
  readonly clouds: readonly HubSprite[];
  /** Lot, house, fence and scenery, back to front. */
  readonly world: readonly HubSprite[];
  /** Static puffs; the scene animates them from `smokeFrom`. */
  readonly smoke: readonly HubSprite[];
  readonly smokeFrom: Point;
  readonly butterflies: readonly HubSprite[];
  readonly mark: HubSprite | null;
  /** Centre of each window (where the camera rides to), by slot. */
  readonly windowCenters: readonly Point[];
}

function assetOf(manifest: ArtManifest, id: string): ArtAsset {
  const asset = manifest.rooms[HUB_ROOM]?.assets[id];
  if (!asset) throw new ArtPlanError(`hub: no asset "${id}"`);
  return asset;
}

function pointOf(asset: ArtAsset, id: string, name: string): Point {
  const point = asset.points?.[name];
  if (!point) throw new ArtPlanError(`hub: "${id}" declares no point "${name}"`);
  return { x: point[0], y: point[1] };
}

/** STYLE §8 / T7: depth of a standing item, the far corner of its footprint. */
export function sortKeyAt(asset: ArtAsset, u: number, v: number): number {
  return u + asset.footprint.du + (v + asset.footprint.dv);
}

/**
 * The hub scene as a list of sprites: pure, so the gallery and the scene draw the same picture.
 * Everything that varies with the palette of the house is built in `display.facadePalette`, the
 * rest in the hub's default palette.
 */
export function planHub(manifest: ArtManifest, layout: HubLayout, display: HubDisplay): HubPlan {
  const { origin, house } = layout;
  const sprite = (id: string, at: Point): HubSprite => {
    const asset = assetOf(manifest, id);
    const palette = paletteInRoom(manifest, HUB_ROOM, asset, display.facadePalette);
    return { ...spriteOf(manifest, HUB_ROOM, id, asset, palette), x: at.x, y: at.y };
  };
  const at = (offset: Point): Point => ({ x: origin.x + offset.x, y: origin.y + offset.y });
  const onLot = (u: number, v: number, z = 0): Point => at(projectOffset(u, v, z));

  const background = layout.background.map((id) => sprite(id, { x: 180, y: 0 }));
  const clouds = layout.clouds.map((c) => sprite(c.asset, c));

  // Standing things sort by the far corner of the footprint; parts of the house share one key and
  // keep their order.
  const standing: { sprite: HubSprite; key: number }[] = [];
  const stand = (s: HubSprite, key: number): void => void standing.push({ sprite: s, key });

  const facadeId = house.parts[0];
  if (!facadeId) throw new ArtPlanError('hub: the house has no parts');
  const facade = assetOf(manifest, facadeId);
  const houseKey = sortKeyAt(facade, facade.place.u, facade.place.v);
  const windowCenters: Point[] = [];
  for (let slot = 0; slot < house.windowSlots; slot++) {
    windowCenters.push(at(pointOf(facade, facadeId, `window.${slot}`)));
  }

  const [first, ...rest] = house.parts;
  stand(sprite(first as string, onLot(0, 0)), houseKey);
  windowCenters.forEach((center, slot) => {
    const view = display.windows[slot] ?? { state: 'closed', look: null };
    const id =
      view.state === 'done'
        ? `${house.windowDonePrefix}${view.look ?? ''}`
        : view.state === 'open'
          ? house.windowOpen
          : house.windowClosed;
    stand(sprite(id, center), houseKey);
  });
  for (const id of rest) stand(sprite(id, onLot(0, 0)), houseKey);

  const porchId = house.parts.find((id) => assetOf(manifest, id).part === 'porch');
  if (display.flowers && porchId) {
    const porch = assetOf(manifest, porchId);
    for (const name of house.flowerPoints) {
      stand(sprite(house.flowers, at(pointOf(porch, porchId, name))), houseKey);
    }
  }

  const fence = assetOf(manifest, house.fence);
  stand(sprite(house.fence, onLot(0, 0)), sortKeyAt(fence, fence.place.u, fence.place.v));
  for (const item of layout.scenery) {
    stand(
      sprite(item.asset, onLot(item.u, item.v)),
      sortKeyAt(assetOf(manifest, item.asset), item.u, item.v),
    );
  }
  // Array.prototype.sort is stable: equal keys keep the order they were added in.
  standing.sort((a, b) => a.key - b.key);
  const world = [sprite(layout.lot, onLot(0, 0)), ...standing.map((s) => s.sprite)];

  const chimneyId = house.parts.find((id) => assetOf(manifest, id).part === 'chimney');
  const chimney = chimneyId ? assetOf(manifest, chimneyId) : null;
  const smokeFrom = at(
    chimney && chimneyId ? pointOf(chimney, chimneyId, 'smoke') : { x: 0, y: 0 },
  );
  const smoke = layout.smoke.puffs.map((p) =>
    sprite(layout.smoke.asset, { x: smokeFrom.x + p.dx, y: smokeFrom.y + p.dy }),
  );
  const butterflies = layout.butterflies.spots.map((spot) =>
    sprite(layout.butterflies.asset, spot),
  );

  const markCenter = display.markSlot === null ? undefined : windowCenters[display.markSlot];
  const mark = markCenter
    ? sprite(layout.mark.asset, {
        x: markCenter.x + layout.mark.dx,
        y: markCenter.y + layout.mark.dy,
      })
    : null;

  return { background, clouds, world, smoke, smokeFrom, butterflies, mark, windowCenters };
}
