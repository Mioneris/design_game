import type { Catalog } from '../domain/catalog';
import type { Appearance } from '../domain/appearance';
import type { DirtKind, GameContent, StandardVariant } from '../domain/content';
import { premiumLooks } from '../domain/premium';
import { clientOf } from '../domain/guest';
import type {
  Emotion,
  PaletteId,
  RoomTypeId,
  Seed,
  SlotId,
  StyleId,
  VariantId,
  ZoneId,
} from '../domain/ids';
import { isStyleMixed, wishKeyOf } from '../domain/order';
import type { OrderSession } from '../domain/order-session';

/**
 * What a tray card is (UI kit): free to pick, free for this order only (trial), closed, a premium
 * variant behind a rewarded ad, a gift (the ad was watched, the look is yet to be chosen), or a
 * premium variant already unlocked in this order.
 */
export type OptionKind =
  'open' | 'trial' | 'locked' | 'premium-ad' | 'premium-gift' | 'premium-ready';

export interface OptionView {
  /** Null on the premium card before it is chosen: the look is picked from a gift once the ad was watched. */
  readonly variantId: VariantId | null;
  /** Null on the closed premium card for the same reason. */
  readonly palette: PaletteId | null;
  /** Null for a premium card: the tray does not show a style on it. */
  readonly styleId: StyleId | null;
  readonly kind: OptionKind;
  readonly selected: boolean;
}

/**
 * What the room camera may do. `fixed`: the overview and nothing else, no pinch and no drag; the
 * finger is for the cleaning. `free`: the pinch and the drag (Р7: no auto-approach to a zone and no
 * zoom buttons; the zone is shown by its golden silhouette).
 */
export type CameraMode = 'fixed' | 'free';

export const cameraModeOf = (isCleaned: boolean): CameraMode => (isCleaned ? 'free' : 'fixed');

/**
 * The tray (variants, zone tabs, "Done") is there once the room is clean: while it is being cleaned
 * the whole room must be seen, and the player has nothing to choose yet.
 */
export const trayVisibleOf = (isCleaned: boolean): boolean => isCleaned;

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
  /** Standard variants in content order, the premium card last. */
  readonly options: readonly OptionView[];
}

/** Everything the room screen draws, read from the domain; the scene keeps no game state of its own. */
export interface RoomView {
  readonly slotId: SlotId;
  readonly roomTypeId: string;
  /** The walls and the floor are tile: it is broken, not torn off. */
  readonly tiled: boolean;
  /** Room types of the whole order, in order. */
  readonly orderRoomTypeIds: readonly string[];
  /**
   * Room types the wish line names: the whole order, or only this room when the rooms want
   * different styles (Р7: the line is about this room's style).
   */
  readonly wishRoomTypeIds: readonly string[];
  /** Seed of the order: the look of each item (recipe A or B, form of a slot) comes from it. */
  readonly orderSeed: Seed;
  readonly clientNameKey: string;
  readonly portrait: Appearance;
  /** The style the client wants in this room (Р7: the rooms of a pair may differ). */
  readonly wishStyleId: StyleId;
  readonly wishKey: string;
  /** Resting mood of the client from the current choices (neutral before the first). */
  readonly mood: Emotion;
  readonly isCleaned: boolean;
  readonly cameraMode: CameraMode;
  /** The tray is shown (the room is clean); until then only the cleaning counter is. */
  readonly trayVisible: boolean;
  /** The rooms of the order want different styles (Р7). */
  readonly styleMixed: boolean;
  /** The dirt of the room, in the domain's order (all done once `isCleaned`). */
  readonly tasks: readonly TaskView[];
  /** Tasks done and all tasks: the "N of M" counter of the cleaning. */
  readonly tasksDone: number;
  readonly tasksTotal: number;
  /** The zones the player chooses for, in room order (tray, tabs, counter). */
  readonly zones: readonly ZoneView[];
  /**
   * Zones that stand furnished from the start (a manual order's `presetZones`, Р7): drawn in the
   * room, not offered in the tray and not scored.
   */
  readonly presetZones: readonly ZoneView[];
  /** Zones with a variant, and all zones: the "N of M" counter. */
  readonly chosen: number;
  readonly total: number;
  /**
   * The "Done" button is enabled: this room is cleaned and every zone has a variant. It only needs
   * its own room, not the whole order.
   */
  readonly canFinish: boolean;
  /** One mark per room of the order for the tabs on top: done, the one being played, to come. */
  readonly roomTabs: readonly RoomTabState[];
  /** "Done" here ends the order; otherwise it closes the room and the player flies to the next. */
  readonly isLastRoom: boolean;
}

/** State of a room tab: ✓ closed, ● being played, ○ still to come (an indicator, not a button). */
export type RoomTabState = 'done' | 'active' | 'next';

function optionOf(
  variant: StandardVariant,
  session: OrderSession,
  catalog: Catalog,
  selected: VariantId | null,
): OptionView {
  let kind: OptionKind;
  if (catalog.isOwned(variant)) kind = 'open';
  else kind = variant.styleId === session.order.trialStyleId ? 'trial' : 'locked';
  return {
    variantId: variant.id,
    palette: variant.palette,
    styleId: variant.styleId,
    kind,
    selected: variant.id === selected,
  };
}

/**
 * The premium card of a zone: the look that was unlocked, the gift of a watched ad, or a closed card
 * when the style of the order has premium looks in this zone and no ad was watched yet; none when it has no looks.
 */
function premiumOptionOf(
  session: OrderSession,
  slot: SlotId,
  content: GameContent,
  roomTypeId: RoomTypeId,
  zone: ZoneId,
  selected: VariantId | null,
): OptionView | null {
  const granted = session.premiumGrantOf(roomTypeId, zone);
  if (granted) {
    return {
      variantId: granted.id,
      palette: granted.palette,
      styleId: null,
      kind: 'premium-ready',
      selected: granted.id === selected,
    };
  }
  if (premiumLooks(content, roomTypeId, zone, session.wishStyleOf(slot)).length === 0) return null;
  if (session.giftOf(slot, zone)) {
    return { variantId: null, palette: null, styleId: null, kind: 'premium-gift', selected: false };
  }
  return { variantId: null, palette: null, styleId: null, kind: 'premium-ad', selected: false };
}

export function describeRoom(
  session: OrderSession,
  slot: SlotId,
  catalog: Catalog,
  content: GameContent,
): RoomView {
  const room = session.room(slot);
  const client = clientOf(session.order, content);
  const variants = [...content.variants.values()].filter(
    (v): v is StandardVariant => v.tier === 'standard' && v.roomTypeId === room.roomType.id,
  );
  const preset = new Set(session.presetZones);
  const all = room.roomType.zones.map((zone): ZoneView => {
    const selected = room.selection(zone.id);
    const standard = variants.filter((v) => v.zoneId === zone.id);
    const premium = premiumOptionOf(session, slot, content, room.roomType.id, zone.id, selected);
    return {
      zoneId: zone.id,
      selectedVariantId: selected,
      options: [
        ...standard.map((v) => optionOf(v, session, catalog, selected)),
        ...(premium ? [premium] : []),
      ],
    };
  });
  const zones = all.filter((z) => !preset.has(z.zoneId));
  const mixed = isStyleMixed(session.order);
  return {
    slotId: slot,
    roomTypeId: room.roomType.id,
    tiled: room.roomType.tiled,
    orderRoomTypeIds: session.order.rooms.map((r) => r.roomTypeId),
    wishRoomTypeIds: mixed ? [room.roomType.id] : session.order.rooms.map((r) => r.roomTypeId),
    orderSeed: session.order.seed,
    clientNameKey: client.nameKey,
    portrait: client.portrait,
    wishStyleId: session.wishStyleOf(slot),
    styleMixed: mixed,
    wishKey: wishKeyOf(session.order, content),
    mood: session.moodOf(slot),
    isCleaned: room.isCleaned,
    cameraMode: cameraModeOf(room.isCleaned),
    trayVisible: trayVisibleOf(room.isCleaned),
    tasks: room.tasks.map((t): TaskView => ({
      id: t.id,
      kind: t.kind,
      u: t.u,
      v: t.v,
      done: t.done,
      progress: t.progress,
      completeAt: t.completeAt,
    })),
    tasksDone: room.tasks.filter((t) => t.done).length,
    tasksTotal: room.tasks.length,
    zones,
    presetZones: all.filter((z) => preset.has(z.zoneId)),
    chosen: zones.filter((z) => z.selectedVariantId !== null).length,
    total: zones.length,
    canFinish: session.canFinishRoom(slot),
    roomTabs: session.rooms.map((r): RoomTabState => {
      if (session.isClosed(r.slotId)) return 'done';
      return r.slotId === session.activeSlot ? 'active' : 'next';
    }),
    isLastRoom: session.rooms[session.rooms.length - 1]?.slotId === slot,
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
