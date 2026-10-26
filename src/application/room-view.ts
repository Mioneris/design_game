import type { Catalog } from '../domain/catalog';
import type { Appearance } from '../domain/appearance';
import type { DirtKind, GameContent, Variant } from '../domain/content';
import { clientOf } from '../domain/guest';
import type {
  Emotion,
  PaletteId,
  RecipeId,
  SlotId,
  StyleId,
  VariantId,
  ZoneId,
} from '../domain/ids';
import { wishKeyOf } from '../domain/order';
import type { OrderSession } from '../domain/order-session';

/**
 * What a tray card is (UI kit): free to pick, free for this order only (trial), closed, a premium
 * variant behind a rewarded ad, or a premium variant already unlocked in this order.
 */
export type OptionKind = 'open' | 'trial' | 'locked' | 'premium-ad' | 'premium-ready';

export interface OptionView {
  readonly variantId: VariantId;
  readonly recipeId: RecipeId;
  readonly palette: PaletteId;
  /** Null for the premium variant: it has no style. */
  readonly styleId: StyleId | null;
  readonly kind: OptionKind;
  readonly selected: boolean;
}

/**
 * What the room camera may do. `fixed`: the overview and nothing else, no zoom buttons and no
 * drag; the finger is for the cleaning. `free`: zoom levels, auto-approach to a zone and the drag.
 */
export type CameraMode = 'fixed' | 'free';

export const cameraModeOf = (isCleaned: boolean): CameraMode => (isCleaned ? 'free' : 'fixed');

/** One piece of dirt as the scene draws it: where it lies, what it is and how far it is cleaned. */
export interface TaskView {
  readonly id: string;
  readonly kind: DirtKind;
  /** Cell of the floor grid (the dirt layout is the domain's, T5). */
  readonly u: number;
  readonly v: number;
  readonly done: boolean;
  /** 0..1, only grows. */
  readonly progress: number;
  /** The progress at which the task counts as done. */
  readonly completeAt: number;
}

export interface ZoneView {
  readonly zoneId: ZoneId;
  readonly selectedVariantId: VariantId | null;
  /** Standard variants in content order, the premium one last. */
  readonly options: readonly OptionView[];
}

/** Everything the room screen draws, read from the domain; the scene keeps no game state of its own. */
export interface RoomView {
  readonly slotId: SlotId;
  readonly roomTypeId: string;
  readonly clientNameKey: string;
  readonly portrait: Appearance;
  readonly wishStyleId: StyleId;
  readonly wishKey: string;
  /** Resting mood of the client from the current choices (neutral before the first). */
  readonly mood: Emotion;
  readonly isCleaned: boolean;
  readonly cameraMode: CameraMode;
  /** The dirt of the room, in the domain's order (all done once `isCleaned`). */
  readonly tasks: readonly TaskView[];
  readonly zones: readonly ZoneView[];
  /** Zones with a variant, and all zones: the "N of M" counter. */
  readonly chosen: number;
  readonly total: number;
  /** The "Done" button is enabled. */
  readonly canFinish: boolean;
}

function optionOf(
  variant: Variant,
  session: OrderSession,
  catalog: Catalog,
  selected: VariantId | null,
): OptionView {
  const standard = variant.tier === 'standard';
  let kind: OptionKind;
  if (!standard) kind = session.isSelectable(variant, catalog) ? 'premium-ready' : 'premium-ad';
  else if (catalog.isOwned(variant)) kind = 'open';
  else kind = variant.styleId === session.order.trialStyleId ? 'trial' : 'locked';
  return {
    variantId: variant.id,
    recipeId: variant.recipeId,
    palette: variant.palette,
    styleId: standard ? variant.styleId : null,
    kind,
    selected: variant.id === selected,
  };
}

export function describeRoom(
  session: OrderSession,
  slot: SlotId,
  catalog: Catalog,
  content: GameContent,
): RoomView {
  const room = session.room(slot);
  const client = clientOf(session.order, content);
  const variants = [...content.variants.values()].filter((v) => v.roomTypeId === room.roomType.id);
  const zones = room.roomType.zones.map((zone): ZoneView => {
    const selected = room.selection(zone.id);
    const own = variants.filter((v) => v.zoneId === zone.id);
    const ordered = [
      ...own.filter((v) => v.tier === 'standard'),
      ...own.filter((v) => v.tier === 'premium'),
    ];
    return {
      zoneId: zone.id,
      selectedVariantId: selected,
      options: ordered.map((v) => optionOf(v, session, catalog, selected)),
    };
  });
  return {
    slotId: slot,
    roomTypeId: room.roomType.id,
    clientNameKey: client.nameKey,
    portrait: client.portrait,
    wishStyleId: session.order.wishStyleId,
    wishKey: wishKeyOf(session.order, content),
    mood: session.moodOf(slot),
    isCleaned: room.isCleaned,
    cameraMode: cameraModeOf(room.isCleaned),
    tasks: room.tasks.map((t): TaskView => ({
      id: t.id,
      kind: t.kind,
      u: t.u,
      v: t.v,
      done: t.done,
      progress: t.progress,
      completeAt: t.completeAt,
    })),
    zones,
    chosen: zones.filter((z) => z.selectedVariantId !== null).length,
    total: zones.length,
    canFinish: session.canFinish,
  };
}

/**
 * Where "auto-advance" goes after a pick: the next zone without a variant, going on from
 * `from` in room order and wrapping round. Null when every zone has one (nothing to advance to:
 * the screen points at "Done" instead).
 */
export function nextEmptyZone(view: RoomView, from: ZoneId): ZoneId | null {
  const start = view.zones.findIndex((z) => z.zoneId === from);
  for (let step = 1; step <= view.zones.length; step++) {
    const zone = view.zones[(start + step) % view.zones.length];
    if (zone && zone.selectedVariantId === null) return zone.zoneId;
  }
  return null;
}
