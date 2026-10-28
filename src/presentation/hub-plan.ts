import type { HouseShape } from '../domain/content';
import type { HubView, HubWindowState, HubWindowView } from '../application/hub-view';
import type { HubLayout } from '../application/hub-layout';
import { paletteInRoom, type ArtAsset, type ArtManifest } from './art-manifest';
import { housePartsOf } from './house-parts';
import { ArtPlanError, spriteOf, type SpritePlan } from './item-plan';
import { projectOffset } from './iso';

export const HUB_ROOM = 'hub';

/** Width of the repeating background tiles (sky, hills), base px. */
export const BACKGROUND_TILE_WIDTH = 360;

export type { HubWindowState, HubWindowView };

/** What the hub shows of the game: the palette of the house and the state of its windows. */
export interface HubDisplay {
  readonly facadePalette: string;
  /** The forms the house is built of: the generator's pick (or the written house's). */
  readonly shape: HouseShape;
  /** One entry per room slot of the house, in slot order; slots past the list have shutters. */
  readonly windows: readonly HubWindowView[];
  /** Flowers at the porch: a room of the house is done. */
  readonly flowers: boolean;
  /** The window that carries the badge of the order (slot index), or none. */
  readonly markSlot: number | null;
  /** Windows of the rooms still to come after `markSlot`: a dimmed badge with their number. */
  readonly queuedSlots: readonly number[];
}

/** What the hub screen model says to draw. */
export function hubDisplayOf(view: HubView): HubDisplay {
  return {
    facadePalette: view.facadePalette,
    shape: view.shape,
    windows: view.windows,
    flowers: view.flowers,
    markSlot: view.markSlot,
    queuedSlots: view.queuedSlots,
  };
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

/** A sprite behind the lot; a tiled one is repeated sideways, the rest drifts (clouds). */
export interface HubBehind extends HubSprite {
  readonly tiled: boolean;
}

export interface HubPlan {
  /** Sky, clouds and hills, bottom to top (by the assets' `order`). */
  readonly behind: readonly HubBehind[];
  /** Lot, house, fence and scenery, back to front. */
  readonly world: readonly HubSprite[];
  /** The window sprites among `world`, by room slot. */
  readonly windows: readonly HubSprite[];
  /** Static puffs; the scene animates them from `smokeFrom`. */
  readonly smoke: readonly HubSprite[];
  readonly smokeFrom: Point;
  readonly butterflies: readonly HubSprite[];
  readonly mark: HubSprite | null;
  /** The dimmed badges of the rooms that wait their turn; the first is room "2". */
  readonly queuedMarks: readonly HubSprite[];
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

  const behind: HubBehind[] = [
    ...layout.background.map((id) => ({ ...sprite(id, { x: 180, y: 0 }), tiled: true })),
    ...layout.clouds.map((c) => ({ ...sprite(c.asset, c), tiled: false })),
  ].sort((a, b) => assetOf(manifest, a.assetId).order - assetOf(manifest, b.assetId).order);

  // Standing things sort by the far corner of the footprint; parts of the house share one key and
  // keep their order.
  const standing: { sprite: HubSprite; key: number }[] = [];
  const stand = (s: HubSprite, key: number): void => void standing.push({ sprite: s, key });

  const parts = housePartsOf(display.shape);
  const facade = assetOf(manifest, parts.facade);
  const houseKey = sortKeyAt(facade, facade.place.u, facade.place.v);
  const windowCenters: Point[] = [];
  for (let slot = 0; slot < house.windowSlots; slot++) {
    windowCenters.push(at(pointOf(facade, parts.facade, `window.${slot}`)));
  }

  stand(sprite(parts.facade, onLot(0, 0)), houseKey);
  const windows: HubSprite[] = [];
  windowCenters.forEach((center, slot) => {
    // A slot past the rooms of the house is shut: not a room that waits, no room at all.
    const view = display.windows[slot];
    const id = !view
      ? parts.window('shut')
      : view.state === 'done'
        ? parts.window('done', view.look ?? '')
        : parts.window(view.state === 'open' ? 'open' : 'closed');
    const window = sprite(id, center);
    windows.push(window);
    stand(window, houseKey);
  });
  stand(sprite(parts.door, onLot(0, 0)), houseKey);
  stand(sprite(parts.porch, onLot(0, 0)), houseKey);
  stand(sprite(parts.roof, onLot(0, 0)), houseKey);
  // The chimney stands on the point of the roof that the roof's art declares, on the side it leans.
  const roof = assetOf(manifest, parts.roof);
  const chimneyId = parts.chimney(roof.seat ?? 'f');
  const chimney = assetOf(manifest, chimneyId);
  const chimneyAt = at(pointOf(roof, parts.roof, 'chimney'));
  stand(sprite(chimneyId, chimneyAt), houseKey);

  if (display.flowers) {
    const porch = assetOf(manifest, parts.porch);
    for (const name of house.flowerPoints) {
      stand(sprite(house.flowers, at(pointOf(porch, parts.porch, name))), houseKey);
    }
  }

  const fence = assetOf(manifest, parts.fence);
  stand(sprite(parts.fence, onLot(0, 0)), sortKeyAt(fence, fence.place.u, fence.place.v));
  for (const item of layout.scenery) {
    stand(
      sprite(item.asset, onLot(item.u, item.v)),
      sortKeyAt(assetOf(manifest, item.asset), item.u, item.v),
    );
  }
  // Array.prototype.sort is stable: equal keys keep the order they were added in.
  standing.sort((a, b) => a.key - b.key);
  const world = [sprite(layout.lot, onLot(0, 0)), ...standing.map((s) => s.sprite)];

  const smokeFrom = {
    x: chimneyAt.x + pointOf(chimney, chimneyId, 'smoke').x,
    y: chimneyAt.y + pointOf(chimney, chimneyId, 'smoke').y,
  };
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

  const queuedMarks = display.queuedSlots.flatMap((slot) => {
    const center = windowCenters[slot];
    return center
      ? [
          sprite(layout.mark.asset, {
            x: center.x + layout.mark.dx,
            y: center.y + layout.mark.dy,
          }),
        ]
      : [];
  });

  return {
    behind,
    world,
    windows,
    smoke,
    smokeFrom,
    butterflies,
    mark,
    queuedMarks,
    windowCenters,
  };
}
