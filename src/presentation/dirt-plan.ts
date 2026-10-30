import type { TaskView } from '../application/room-view';
import { furnitureAssetOf, wallPlaneOf } from '../domain/cleaning';
import type { DirtKind, WallPlane } from '../domain/content';
import type { Point } from '../domain/erase-grid';
import type { ArtAsset, ArtManifest } from './art-manifest';
import { fitStainToFloor } from '../application/stain-fit';
import { itemOfAsset, type ItemPlan } from './item-plan';
import { GRID_N, HH, HW, project, type ScreenPoint } from './iso';
import type { Surface } from './clean-fx-math';
import { floorCuts, wallCuts, type PeelCut } from './peel-geometry';

/** Box against the anchor of an item, base px. */
export interface LocalBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * One piece of dirt as the room draws it: the art asset picked for a task, standing at the task's
 * cell. Trash is a picture to drag (hit box = the frame), a stain is a mask to erase (hit polygon
 * = the `hit` of the asset). Which asset a task gets is decided here, not by the domain: it only
 * changes how the dirt looks.
 */
export interface DirtItem {
  readonly taskId: string;
  readonly kind: DirtKind;
  readonly assetId: string;
  readonly plan: ItemPlan;
  readonly box: LocalBox;
  readonly hit: readonly Point[] | null;
  /** One strip of wallpaper or floor (Ф10.2, 10.3); null for everything else. */
  readonly peel: PeelStripPlan | null;
}

/** A picture on a peeled surface: the old wall itself, or a crack, a web, a torn patch lying on it. */
export interface PeelLayerPlan {
  /** Key of the atlas in the manifest, and the frame in it. */
  readonly atlas: string;
  readonly frame: string;
  /** Top-left of the frame against the anchor of the surface, base px. */
  readonly left: number;
  readonly top: number;
  readonly textureScale: number;
}

/**
 * The surface cut into strips that come off one by one (`peel-geometry`: a wall along the seams of
 * its wallpaper, the floor along its boards). Every strip draws the whole surface (all `layers`)
 * into a box of its own, `rect`; `hit` is the part of the surface in it. `corner` is where the
 * finger takes the strip and `dir` the way it is pulled, `length` how far it reaches.
 */
export interface PeelStripPlan {
  readonly index: number;
  readonly count: number;
  readonly anchorAt: ScreenPoint;
  readonly rect: {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
  };
  readonly hit: readonly Point[];
  readonly dir: Point;
  readonly corner: Point;
  readonly length: number;
  /** The surface the strip lies on and the slope of its fold lines (see `PeelCut`). */
  readonly surface: Surface;
  readonly shear: number;
  readonly layers: readonly PeelLayerPlan[];
}

/** How far short of the floor edge a stain stops, px: covers the picture reaching past its `hit`. */
export const STAIN_EDGE_MARGIN_PX = 4;

/** Where a task's picture stands: a floor stain is moved in off the edge of the floor, the rest stay on their cell. */
export function dirtPlace(
  task: Pick<TaskView, 'kind' | 'u' | 'v'>,
  asset: ArtAsset,
): { u: number; v: number } {
  if (task.kind !== 'stain' || asset.interaction?.type !== 'erase') return task;
  return fitStainToFloor(
    task,
    asset.interaction.hit,
    { width: GRID_N, height: GRID_N },
    { hw: HW, hh: HH },
    STAIN_EDGE_MARGIN_PX,
  );
}

const isTrash = (a: ArtAsset): boolean => a.state === 'before' && a.interaction?.type === 'drag';
/** Stains on the floor only: the layout of the domain is a layout of floor cells. */
const isFloorStain = (a: ArtAsset): boolean =>
  a.state === 'before' && a.interaction?.type === 'erase' && a.plane === null;

/** Same cell, same asset, on every device: the choice depends on the cell only. */
function cellHash(task: Pick<TaskView, 'u' | 'v'>): number {
  return Math.abs(Math.round(task.u * 10) * 31 + Math.round(task.v * 10) * 17);
}

/** A different asset for each task of a kind while the pool lasts, then they repeat. */
export function pickAssets(
  pool: readonly string[],
  tasks: readonly Pick<TaskView, 'id' | 'u' | 'v'>[],
): Map<string, string> {
  const picked = new Map<string, string>();
  const used = new Set<string>();
  for (const task of tasks) {
    if (pool.length === 0) break;
    let index = cellHash(task) % pool.length;
    for (let step = 0; step < pool.length && used.has(pool[index] as string); step++) {
      index = (index + 1) % pool.length;
    }
    const id = pool[index] as string;
    used.add(id);
    if (used.size === pool.length) used.clear();
    picked.set(task.id, id);
  }
  return picked;
}

/** The depth key of a piece of trash standing at (u, v): the far corner of its footprint. */
const trashSortKey = (asset: ArtAsset, u: number, v: number): number =>
  u + v + asset.footprint.du + asset.footprint.dv;

const isOldWall = (a: ArtAsset, plane: WallPlane): boolean =>
  a.state === 'before' && a.layer === 'wall' && a.plane === plane;
/** Everything that lies on a wall of the old room: cracks, webs, torn patches, wall stains. */
const isWallDecor = (a: ArtAsset, plane: WallPlane): boolean =>
  a.state === 'before' && a.layer === 'wall-decor' && a.plane === plane && a.kind === null;
const isOldFloor = (a: ArtAsset): boolean => a.state === 'before' && a.layer === 'floor';

/** The assets a surface task draws (the old surface first, then what lies on it), by id. */
function surfaceAssets(
  assets: Readonly<Record<string, ArtAsset>>,
  task: Pick<TaskView, 'id' | 'kind'>,
): string[] {
  const ids = Object.keys(assets).sort();
  if (task.kind === 'floor') return ids.filter((id) => isOldFloor(assets[id] as ArtAsset));
  const plane = wallPlaneOf(task);
  if (!plane) return [];
  const wall = ids.filter((id) => isOldWall(assets[id] as ArtAsset, plane));
  const decor = ids
    .filter((id) => isWallDecor(assets[id] as ArtAsset, plane))
    .sort((a, b) => (assets[a] as ArtAsset).order - (assets[b] as ArtAsset).order);
  return [...wall, ...decor];
}

/** The ids of the assets that tasks draw themselves, so the static part of the room leaves them out. */
function claimedAssets(
  assets: Readonly<Record<string, ArtAsset>>,
  tasks: readonly TaskView[],
): Set<string> {
  const claimed = new Set<string>();
  for (const task of tasks) {
    const piece = furnitureAssetOf(task);
    if (piece) claimed.add(piece);
    surfaceAssets(assets, task).forEach((id) => claimed.add(id));
  }
  return claimed;
}

/**
 * The dirt of the room: a drawable for every task that is not done yet. Trash and stains are
 * placed by the task's cell, old furniture by the place of its art, wallpaper and the floor are
 * cut into strips. With `pristine` (the picture of the room before the first task, for the "before"
 * snapshot) only trash and stains are dirt: the rest is part of the static picture.
 */
export function planDirt(
  manifest: ArtManifest,
  roomTypeId: string,
  tasks: readonly TaskView[],
  pristine = false,
): DirtItem[] {
  const assets = manifest.rooms[roomTypeId]?.assets ?? {};
  const pool = (test: (a: ArtAsset) => boolean): string[] =>
    Object.entries(assets)
      .filter(([, a]) => test(a))
      .map(([id]) => id)
      .sort();
  const trash = pickAssets(
    pool(isTrash),
    tasks.filter((t) => t.kind === 'trash'),
  );
  const stains = pickAssets(
    pool(isFloorStain),
    tasks.filter((t) => t.kind === 'stain'),
  );
  const items: DirtItem[] = [];
  for (const task of tasks) {
    if (task.done && !pristine) continue;
    if (task.kind === 'wallpaper' || task.kind === 'floor') {
      if (!pristine) items.push(...peelItems(manifest, roomTypeId, assets, task));
      continue;
    }
    if (task.kind === 'furniture' && pristine) continue;
    const assetId =
      task.kind === 'furniture'
        ? furnitureAssetOf(task)
        : (task.kind === 'trash' ? trash : stains).get(task.id);
    const asset = assetId ? assets[assetId] : undefined;
    if (!assetId || !asset) continue;
    const base = itemOfAsset(manifest, roomTypeId, assetId, asset, manifest.defaultPalette);
    const at = dirtPlace(task, asset);
    const plan: ItemPlan = {
      ...base,
      id: `${task.kind}:${task.id}`,
      place: { u: at.u, v: at.v, z: 0 },
      sortKey: task.kind === 'trash' ? trashSortKey(asset, task.u, task.v) : base.sortKey,
    };
    const [w, h] = asset.size;
    const [ax, ay] = asset.anchor;
    items.push({
      taskId: task.id,
      kind: task.kind,
      assetId,
      plan,
      box: { left: -ax, top: -ay, right: w - ax, bottom: h - ay },
      hit: asset.interaction?.type === 'erase' ? asset.interaction.hit : null,
      peel: null,
    });
  }
  return items;
}

/** The strips of one wallpaper or floor task, in the order they come off; empty when the art has no such surface. */
function peelItems(
  manifest: ArtManifest,
  roomTypeId: string,
  assets: Readonly<Record<string, ArtAsset>>,
  task: TaskView,
): DirtItem[] {
  const [baseId, ...rest] = surfaceAssets(assets, task);
  const base = baseId ? assets[baseId] : undefined;
  if (!baseId || !base) return [];
  const plane = wallPlaneOf(task);
  const anchorAt = project(base.place.u, base.place.v, base.place.z);
  const [w, h] = base.size;
  const [ax, ay] = base.anchor;
  const layers = [baseId, ...rest].map((id): PeelLayerPlan => {
    const asset = assets[id] as ArtAsset;
    const sprite = itemOfAsset(manifest, roomTypeId, id, asset, manifest.defaultPalette).sprites[0];
    if (!sprite) throw new Error(`peel layer ${id} has no picture`);
    const at = project(asset.place.u, asset.place.v, asset.place.z);
    return {
      atlas: sprite.atlas,
      frame: sprite.frame,
      left: at.x - asset.anchor[0] - anchorAt.x,
      top: at.y - asset.anchor[1] - anchorAt.y,
      textureScale: sprite.textureScale,
    };
  });
  const plan = itemOfAsset(manifest, roomTypeId, baseId, base, manifest.defaultPalette);
  const frame = { left: -ax, top: -ay, right: w - ax, bottom: h - ay };
  const cuts: PeelCut[] = plane ? wallCuts(plane, frame) : floorCuts();
  return cuts.map((cut, index) => ({
    taskId: task.id,
    kind: task.kind,
    assetId: baseId,
    plan,
    box: { left: -ax, top: -ay, right: w - ax, bottom: h - ay },
    hit: null,
    peel: {
      index,
      count: cuts.length,
      anchorAt,
      rect: cut.rect,
      hit: cut.hit,
      dir: cut.dir,
      corner: cut.corner,
      length: cut.length,
      surface: cut.surface,
      shear: cut.shear,
      layers,
    },
  }));
}

/**
 * What lies under a peeled surface: the clean wall or floor of the finished room in its plain
 * palette, drawn below the old one (order -1), so that a peeled strip shows the bare surface.
 */
export function planBare(
  manifest: ArtManifest,
  roomTypeId: string,
  tasks: readonly TaskView[],
): ItemPlan[] {
  const assets = manifest.rooms[roomTypeId]?.assets ?? {};
  const bare: ItemPlan[] = [];
  for (const task of tasks) {
    if (task.kind !== 'wallpaper' && task.kind !== 'floor') continue;
    const plane = wallPlaneOf(task);
    for (const [id, asset] of Object.entries(assets)) {
      const matches =
        task.kind === 'floor'
          ? asset.state === 'after' && asset.layer === 'floor' && asset.kind === null
          : asset.state === 'after' && asset.layer === 'wall' && asset.plane === plane;
      if (!matches) continue;
      const plan = itemOfAsset(manifest, roomTypeId, id, asset, manifest.defaultPalette);
      bare.push({ ...plan, id: `bare:${id}`, order: -1 });
    }
  }
  return bare;
}

/**
 * Everything of the "before" room that never moves: old shell and furniture, cracks, webs, debris.
 * What a task draws itself (`tasks`: a piece of furniture, a wall, the floor) is left out.
 */
export function planBeforeStatics(
  manifest: ArtManifest,
  roomTypeId: string,
  tasks: readonly TaskView[] = [],
): ItemPlan[] {
  const assets = manifest.rooms[roomTypeId]?.assets ?? {};
  const claimed = claimedAssets(assets, tasks);
  return Object.entries(assets)
    .filter(([id]) => !claimed.has(id))
    .filter(([, a]) => (a.state === 'before' || a.state === 'both') && a.interaction === null)
    .filter(([, a]) => a.kind === null && a.layer !== 'fx')
    .map(([id, asset]) => itemOfAsset(manifest, roomTypeId, id, asset, manifest.defaultPalette));
}
