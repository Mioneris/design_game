import type { HouseShape } from '../domain/content';
import type { HubView, HubWindowState, HubWindowView } from '../application/hub-view';
import type { DecorMove, HubLayout } from '../application/hub-layout';
import { mulberry32 } from '../domain/rng';
import { defaultPaletteOf, paletteInRoom, type ArtAsset, type ArtManifest } from './art-manifest';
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
  /** The world theme the scene is drawn in (STYLE §17); the free day theme when unset. */
  readonly theme?: string;
}

/** What the hub screen model says to draw. */
export function hubDisplayOf(view: HubView): HubDisplay {
  return {
    facadePalette: view.facadePalette,
    theme: view.theme,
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

/** How a decor piece moves: the move, its period against the feel value and where it starts in the cycle. */
export interface DecorInfo {
  readonly move: DecorMove | null;
  readonly k: number;
  readonly phase: number;
}

/** A sprite of the hub with its place in the 360 x 640 base (the sprite's origin lands on x, y). */
export interface HubSprite extends SpritePlan {
  readonly x: number;
  readonly y: number;
  /** Own scale of a decor piece against the picture's (negative: mirrored); unset: 1. */
  readonly scale?: number;
  /** Set on a piece of the theme's decor. */
  readonly decor?: DecorInfo;
}

/**
 * A sprite behind the lot; a tiled one is repeated sideways, a decor piece too (it stays where it
 * is on each tile), the rest drifts (clouds).
 */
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
  /** The theme's falling pieces (snow, petals) over everything, each in its own place in the cycle. */
  readonly front: readonly HubSprite[];
}

/** Ground colour and veil colour of a theme: the theme's own palette, `hub.json` for the day. */
export function themeColors(
  manifest: ArtManifest,
  layout: HubLayout,
  theme: string | undefined,
): { field: string; veil: string } {
  const own = theme === undefined ? undefined : manifest.rooms[HUB_ROOM]?.themes?.[theme];
  return own
    ? { field: own.field, veil: own.veil }
    : { field: layout.fieldColor, veil: layout.veilColor };
}

/** The palette a theme gives a facade (`night-brick`): the facade the hub has, else the hub's default. */
export function themePaletteOf(manifest: ArtManifest, theme: string, facade: string): string {
  const own = manifest.rooms[HUB_ROOM]?.palettes;
  return `${theme}-${own && own.includes(facade) ? facade : defaultPaletteOf(manifest, HUB_ROOM)}`;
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
  const theme = display.theme ?? layout.themes.free;
  const themed = theme !== layout.themes.free && manifest.rooms[HUB_ROOM]?.themes?.[theme];
  const themePalette = themePaletteOf(manifest, theme, display.facadePalette);
  const sprite = (id: string, at: Point): HubSprite => {
    const asset = assetOf(manifest, id);
    const palette =
      themed && asset.themed
        ? themePalette
        : paletteInRoom(manifest, HUB_ROOM, asset, display.facadePalette);
    return { ...spriteOf(manifest, HUB_ROOM, id, asset, palette), x: at.x, y: at.y };
  };
  const decorSet = (themed && layout.themes.decor[theme]) || undefined;
  let decorIndex = 0;
  /** A piece of the theme's decor: its art is `decor-<theme>-<name>`, built in the theme palette. */
  const decorSprite = (
    name: string,
    at: Point,
    scale: number,
    move: DecorMove | undefined,
    k = 1,
  ): HubSprite => {
    const id = `decor-${theme}-${name}`;
    const asset = assetOf(manifest, id);
    decorIndex += 1;
    return {
      ...spriteOf(manifest, HUB_ROOM, id, asset, themePalette),
      x: at.x,
      y: at.y,
      scale,
      decor: { move: move ?? null, k, phase: (decorIndex * 0.37) % 1 },
    };
  };
  const at = (offset: Point): Point => ({ x: origin.x + offset.x, y: origin.y + offset.y });
  const onLot = (u: number, v: number, z = 0): Point => at(projectOffset(u, v, z));

  // Bottom to top by the assets' `order`; the decor between the sky and the hills ("far") and over
  // the clouds ("sky") takes a place of its own in that order.
  const rankOf = (id: string): number => assetOf(manifest, id).order;
  const skyRank = Math.min(...layout.background.map(rankOf));
  const cloudsRank = Math.max(
    ...layout.background.map(rankOf),
    ...layout.clouds.map((c) => rankOf(c.asset)),
  );
  const layers: { sprite: HubBehind; rank: number }[] = [
    ...layout.background.map((id) => ({
      sprite: { ...sprite(id, { x: 180, y: 0 }), tiled: true },
      rank: rankOf(id),
    })),
    ...(decorSet?.noClouds ? [] : layout.clouds).map((c) => ({
      sprite: { ...sprite(c.asset, c), tiled: false },
      rank: rankOf(c.asset),
    })),
    ...(decorSet?.far ?? []).map((d) => ({
      sprite: { ...decorSprite(d.asset, d, d.scale, d.move, d.k), tiled: false },
      rank: skyRank + 0.5,
    })),
    ...(decorSet?.sky ?? []).map((d) => ({
      sprite: { ...decorSprite(d.asset, d, d.scale, d.move, d.k), tiled: false },
      rank: cloudsRank + 0.5,
    })),
  ];
  const behind: HubBehind[] = layers.sort((a, b) => a.rank - b.rank).map((l) => l.sprite);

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
  // The decor on the lot: the pieces of the front corner are drawn over the fence.
  const corner = layout.themes.front;
  for (const d of decorSet?.lot ?? []) {
    const asset = assetOf(manifest, `decor-${theme}-${d.asset}`);
    const inFront = d.u >= corner.u && d.v >= corner.v;
    stand(
      decorSprite(d.asset, onLot(d.u, d.v, d.z ?? 0), d.scale, d.move),
      sortKeyAt(asset, d.u, d.v) + (inFront ? 5 : 0),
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

  // Snow and petals: copies of one piece, each at its own x and place in the fall.
  const front: HubSprite[] = [];
  if (decorSet?.front) {
    const f = decorSet.front;
    const next = mulberry32(f.seed);
    for (let i = 0; i < f.count; i++) {
      const x = next() * 360;
      const phase = next();
      const scale = f.minScale + next() * (f.maxScale - f.minScale);
      const k = 1 + (i % (f.move === 'flake' ? 5 : 4)) * 0.18;
      front.push({
        ...decorSprite(f.asset, { x, y: 0 }, scale, f.move, k),
        decor: { move: f.move, k, phase },
      });
    }
  }

  return {
    behind,
    front,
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

/** The palette the scene's facade parts are built in: the theme's, or the house's own in the day. */
export function scenePaletteOf(
  manifest: ArtManifest,
  layout: HubLayout,
  theme: string | undefined,
  facade: string,
): string {
  return theme !== undefined &&
    theme !== layout.themes.free &&
    manifest.rooms[HUB_ROOM]?.themes?.[theme]
    ? themePaletteOf(manifest, theme, facade)
    : facade;
}

/** The gift of a new theme stands here on the lot (STYLE §17.1), a cell of the lot's grid. */
export const GIFT_CELL = { u: 5.0, v: 3.3 } as const;

/** Screen point (base px) of the gift's place; the ring of light starts from it. */
export function giftPoint(layout: HubLayout): Point {
  const offset = projectOffset(GIFT_CELL.u, GIFT_CELL.v);
  return { x: layout.origin.x + offset.x, y: layout.origin.y + offset.y };
}
