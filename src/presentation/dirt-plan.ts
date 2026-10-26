import type { TaskView } from '../application/room-view';
import type { DirtKind } from '../domain/content';
import type { Point } from '../domain/erase-grid';
import type { ArtAsset, ArtManifest } from './art-manifest';
import { itemOfAsset, type ItemPlan } from './item-plan';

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

/**
 * The dirt of the room: a drawable for every task that is not done yet (all of them when
 * `pristine`, the picture of the room before the first task, for the "before" snapshot).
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
    const assetId = (task.kind === 'trash' ? trash : stains).get(task.id);
    const asset = assetId ? assets[assetId] : undefined;
    if (!assetId || !asset) continue;
    const base = itemOfAsset(manifest, roomTypeId, assetId, asset, manifest.defaultPalette);
    const plan: ItemPlan = {
      ...base,
      id: `${task.kind}:${task.id}`,
      place: { u: task.u, v: task.v, z: 0 },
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
    });
  }
  return items;
}

/** Everything of the "before" room that never moves: old shell and furniture, cracks, webs, debris. */
export function planBeforeStatics(manifest: ArtManifest, roomTypeId: string): ItemPlan[] {
  const assets = manifest.rooms[roomTypeId]?.assets ?? {};
  return Object.entries(assets)
    .filter(([, a]) => (a.state === 'before' || a.state === 'both') && a.interaction === null)
    .filter(([, a]) => a.kind === null && a.layer !== 'fx')
    .map(([id, asset]) => itemOfAsset(manifest, roomTypeId, id, asset, manifest.defaultPalette));
}
