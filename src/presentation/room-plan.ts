import type { RoomView } from '../application/room-view';
import type { GameContent, Variant } from '../domain/content';
import { lookOf } from '../domain/look';
import type { Seed, SlotId, StyleId, VariantId, ZoneId } from '../domain/ids';
import type { Order } from '../domain/order';
import { atlasFor, compareDrawOrder, type ArtManifest } from './art-manifest';
import {
  ArtPlanError,
  planCompanions,
  planItem,
  planScenery,
  planShell,
  type ItemPlan,
} from './item-plan';
import { planBare, planBeforeStatics, planDirt, type DirtItem } from './dirt-plan';
import { project } from './iso';

/** An item of the room and the zone it belongs to (null for scenery); `dirt` marks a piece of the "before" dirt. */
export interface RoomItem {
  readonly plan: ItemPlan;
  readonly zoneId: ZoneId | null;
  readonly dirt?: DirtItem;
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** What one variant puts into the room: the item built from its recipe and the zone companions. */
export interface VariantPlan {
  readonly item: ItemPlan;
  readonly companions: readonly ItemPlan[];
}

function variantOf(content: GameContent, id: VariantId): Variant {
  const variant = content.variants.get(id);
  if (!variant) throw new ArtPlanError(`unknown variant "${id}"`);
  return variant;
}

/** What decides the look of an item in an order: the order's seed and the room it stands in. */
export interface LookKey {
  readonly seed: Seed;
  readonly slotId: SlotId;
}

export const lookKeyOf = (view: Pick<RoomView, 'orderSeed' | 'slotId'>): LookKey => ({
  seed: view.orderSeed,
  slotId: view.slotId,
});

/**
 * The recipe a variant shows in this order (recipe A or B, form of each slot: `lookOf`) assembled
 * in its palette, plus the companions of its zone.
 */
export function planVariant(
  manifest: ArtManifest,
  content: GameContent,
  variantId: VariantId,
  look: LookKey,
): VariantPlan {
  const variant = variantOf(content, variantId);
  const room = content.roomTypes.get(variant.roomTypeId);
  const zone = room?.zones.find((z) => z.id === variant.zoneId);
  if (!zone) throw new ArtPlanError(`variant "${variantId}": no zone`);
  const recipe = lookOf(variant, look.seed, look.slotId, content);
  return {
    item: planItem(manifest, zone, recipe, variant.palette),
    companions: planCompanions(manifest, variant.roomTypeId, variant.zoneId, variant.palette),
  };
}

/**
 * Everything the room shows for its current choices, in drawing order (layer, then order or
 * sortKey and z). A zone with a variant shows its recipe and companions in the variant's palette;
 * a zone without one shows its bare shell (floor, walls, slab) or nothing. Scenery is always there.
 */
export function planRoom(manifest: ArtManifest, content: GameContent, view: RoomView): RoomItem[] {
  const items: RoomItem[] = planScenery(manifest, view.roomTypeId).map((plan) => ({
    plan,
    zoneId: null,
  }));
  // The preset zones (Р7) stand in the room like any chosen one; they are only not offered.
  for (const zone of [...view.zones, ...view.presetZones]) {
    const plans = zone.selectedVariantId
      ? (() => {
          const built = planVariant(manifest, content, zone.selectedVariantId, lookKeyOf(view));
          return [built.item, ...built.companions];
        })()
      : planShell(manifest, view.roomTypeId, zone.zoneId);
    for (const plan of plans) items.push({ plan, zoneId: zone.zoneId });
  }
  return items.sort((a, b) => compareDrawOrder(a.plan, b.plan));
}

/**
 * The room before the cleaning: the old shell and furniture and the static damage, plus the dirt
 * of the tasks that are not done. Sorted like the "after" room, and built by the same assemblers;
 * it lies over the "after" layer and fades out once the room is clean.
 *
 * With `pristine` it is the whole old room as one still picture (every task as it was before the
 * first one), for the "before" snapshot. Otherwise a task draws its own piece (an old sofa, a wall,
 * the floor), and where a wall or the floor is a task the clean surface lies under it, so that
 * what is peeled off shows the bare wall or floor. A wall or floor is cut into strips (`peel-geometry`).
 */
export function planBefore(manifest: ArtManifest, view: RoomView, pristine = false): RoomItem[] {
  const tasks = pristine ? [] : view.tasks;
  const plain = (plan: ItemPlan): RoomItem => ({ plan, zoneId: null });
  const statics: RoomItem[] = [
    ...planBeforeStatics(manifest, view.roomTypeId, tasks).map(plain),
    ...(pristine ? [] : planBare(manifest, view.roomTypeId, view.tasks).map(plain)),
  ];
  const dirt: RoomItem[] = planDirt(manifest, view.roomTypeId, view.tasks, pristine).map((d) => ({
    plan: d.plan,
    zoneId: null,
    dirt: d,
  }));
  return [...statics, ...dirt].sort((a, b) => compareDrawOrder(a.plan, b.plan));
}

/** Atlas keys the plan draws from (premium frames live in a lazy atlas). */
export function atlasKeysOf(plans: readonly ItemPlan[]): Set<string> {
  return new Set(plans.flatMap((plan) => plan.sprites.map((s) => s.atlas)));
}

/**
 * The atlases of an order not started yet, to load ahead (Р7): its first room in the default palette
 * and in every style its tray can show with a picture (open styles and its trial).
 */
export function orderAtlasKeys(
  manifest: ArtManifest,
  content: GameContent,
  order: Order,
  isOpen: (style: StyleId) => boolean,
): string[] {
  const room = order.rooms[0];
  if (!room) return [];
  const styles = [...content.styles.keys()].filter(
    (style) => isOpen(style) || style === order.trialStyleId,
  );
  return [manifest.defaultPalette, ...styles].flatMap(
    (palette) => atlasFor(manifest, room.roomTypeId, palette)?.key ?? [],
  );
}

/** Tray cards that show the variant's picture (`TrayView`); a closed card is a lock. */
const CARDS_WITH_PICTURES: ReadonlySet<string> = new Set(['open', 'trial', 'premium-ready']);

/**
 * Every atlas a room of an order draws from: the room as it stands, the old room, and the pictures
 * of the tray cards (Р7: a style's looks are an atlas of their own, loaded when an order shows them).
 */
export function roomAtlasKeys(
  manifest: ArtManifest,
  content: GameContent,
  view: RoomView,
): Set<string> {
  const look = lookKeyOf(view);
  const cards = [...view.zones, ...view.presetZones].flatMap((zone) =>
    zone.options.flatMap((option) =>
      option.variantId !== null && CARDS_WITH_PICTURES.has(option.kind)
        ? [planVariant(manifest, content, option.variantId, look).item]
        : [],
    ),
  );
  return atlasKeysOf([
    ...planRoom(manifest, content, view).map((i) => i.plan),
    ...planBefore(manifest, view, true).map((i) => i.plan),
    ...cards,
  ]);
}

/**
 * Box of an item's pictures from the manifest frame sizes (glow included): in world px, or against
 * the item's own anchor when `relative`.
 */
export function itemBox(plan: ItemPlan, relative = false): Box {
  const at = relative ? { x: 0, y: 0 } : project(plan.place.u, plan.place.v, plan.place.z);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const sprite of plan.sprites) {
    const [w, h] = sprite.size;
    const [ax, ay] = sprite.anchor;
    minX = Math.min(minX, at.x - ax);
    minY = Math.min(minY, at.y - ay);
    maxX = Math.max(maxX, at.x - ax + w);
    maxY = Math.max(maxY, at.y - ay + h);
  }
  if (plan.glow) {
    const r = Math.max(...plan.glow.rings.map((g) => g.radius));
    minX = Math.min(minX, at.x + plan.glow.dx - r);
    maxX = Math.max(maxX, at.x + plan.glow.dx + r);
    minY = Math.min(minY, at.y + plan.glow.dy - r);
    maxY = Math.max(maxY, at.y + plan.glow.dy + r);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** Smallest box around all the boxes; null for none. */
export function unionBox(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null;
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.w));
  const maxY = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * Where a zone is on screen, for the highlight: the chosen variant's item, or the first variant's
 * when nothing is chosen yet (the shapes of a zone's variants sit in the same place). Companions
 * (the small plant, the pouf) are left out, or the ring would stretch over half the room.
 */
export function zoneBox(
  manifest: ArtManifest,
  content: GameContent,
  view: RoomView,
  zoneId: ZoneId,
): Box | null {
  const zone = view.zones.find((z) => z.zoneId === zoneId);
  const variantId = zone?.selectedVariantId ?? zone?.options[0]?.variantId;
  if (!variantId) return null;
  return itemBox(planVariant(manifest, content, variantId, lookKeyOf(view)).item);
}

/** Where to put and how to scale an item so that it fits a window (miniature in a tray card). */
export function fitInto(
  box: Box,
  width: number,
  height: number,
): { scale: number; x: number; y: number } {
  const scale = Math.min(width / box.w, height / box.h);
  return {
    scale,
    x: width / 2 - (box.x + box.w / 2) * scale,
    y: height / 2 - (box.y + box.h / 2) * scale,
  };
}
