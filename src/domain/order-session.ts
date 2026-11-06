import { layoutDirt, type LayoutOptions } from './cleaning';
import type { VariantAccess } from './catalog';
import {
  PREMIUM_PALETTE,
  type Client,
  type GameContent,
  type PremiumVariant,
  type Variant,
} from './content';
import { DomainError } from './errors';
import { EventSource } from './events';
import { clientOf } from './guest';
import {
  zoneId,
  type Coins,
  type Emotion,
  type PaletteId,
  type RoomTypeId,
  type SlotId,
  type Stars,
  type StyleId,
  type VariantId,
  type ZoneId,
} from './ids';
import { presetZonesOf, wishStyleOf, type Order } from './order';
import { offerGift, type GiftOffer } from './premium';
import { RoomState, type RoomStateSnapshot } from './room-state';
import { deriveSeed } from './rng';
import {
  emotionFor,
  fitOf,
  moodFor,
  payoutFor,
  pointsFor,
  scoreOf,
  starsFor,
  streakBonus,
  type StyleFit,
} from './rules';

/**
 * The zone whose choice is seen from outside: a finished room shows these curtains in its window
 * of the hub (TZ, «Мир и уровни»). Curtains are a shared zone, every room type has them.
 */
export const WINDOW_ZONE = zoneId('curtains');

const giftKey = (slot: SlotId, zone: ZoneId): string => `${slot}|${zone}`;

export interface OrderResult {
  readonly orderId: Order['id'];
  /** Zones where the client got the favorite style. */
  readonly matched: number;
  /** Zones where the client got the "also likes" style (half points by default). */
  readonly partial: number;
  readonly total: number;
  readonly score: number;
  readonly stars: Stars;
  /** Paid for the order: the stars' payout and the bonus of the streak on top (`streakBonus`). */
  readonly payout: Coins;
  /** Which order in a row of this run this was (1 for the first), and what the streak added (Р7). */
  readonly streak: number;
  readonly streakBonus: Coins;
}

export interface OrderSessionSnapshot {
  readonly order: Order;
  readonly rooms: readonly RoomStateSnapshot[];
  readonly premiumGrants: readonly VariantId[];
  /** Gifts a watched ad opened and the player has not chosen from yet (v7). */
  readonly giftOffers: readonly GiftOffer[];
  /** Index in `order.rooms` of the room being played; the rooms before it are closed. */
  readonly activeRoomIndex: number;
}

/**
 * The order being played. Rules: clean a room first, then choose freely (any zone, any number
 * of times) until "Done"; only the final state is scored. A two-room order goes room by room (TZ,
 * «Заказ на две комнаты»): "Done" closes the room for good, only then the next one opens.
 */
export class OrderSession extends EventSource {
  private finished = false;
  private clientCache: Client | undefined;

  private constructor(
    readonly order: Order,
    readonly rooms: readonly RoomState[],
    private readonly content: GameContent,
    private readonly premiumGrants: Set<VariantId>,
    private readonly gifts: Map<string, GiftOffer>,
    private activeIndex = 0,
  ) {
    super();
  }

  /**
   * A new order. Zones the manual order presets (`presetZones`, Р7) stand furnished at once with the
   * first variant of the room's style.
   */
  static start(order: Order, content: GameContent): OrderSession {
    const preset = presetZonesOf(order, content);
    const rooms = order.rooms.map((slot, index) => {
      const roomType = content.roomTypes.get(slot.roomTypeId);
      if (!roomType) throw new DomainError('UNKNOWN_REF', `Room type ${slot.roomTypeId}`);
      const tasks = layoutDirt(
        roomType,
        deriveSeed(order.seed, index),
        content.economy.cleaning,
        fixedCleaningOf(order, content),
      );
      const selections = new Map<ZoneId, VariantId>();
      for (const zone of preset) {
        const variant = firstVariantOf(content, roomType.id, zone, slot.wishStyleId);
        if (variant) selections.set(zone, variant.id);
      }
      return new RoomState(slot.id, roomType, tasks, selections);
    });
    const session = new OrderSession(order, rooms, content, new Set(), new Map());
    session.record({
      type: 'OrderStarted',
      orderId: order.id,
      slotIds: order.rooms.map((r) => r.id),
      wishStyleIds: order.rooms.map((r) => r.wishStyleId),
      trialStyleId: order.trialStyleId,
    });
    return session;
  }

  /** Throws `DomainError` when the snapshot points at content that no longer exists. */
  static restore(snapshot: OrderSessionSnapshot, content: GameContent): OrderSession {
    const rooms = snapshot.rooms.map((s) => {
      const slot = snapshot.order.rooms.find((r) => r.id === s.slotId);
      const roomType = slot && content.roomTypes.get(slot.roomTypeId);
      if (!roomType) throw new DomainError('UNKNOWN_REF', `Slot ${s.slotId}`);
      const room = RoomState.restore(roomType, s);
      for (const [zone, variantId] of room.selections()) {
        const variant = content.variants.get(variantId);
        if (!variant || variant.roomTypeId !== roomType.id || variant.zoneId !== zone) {
          throw new DomainError('UNKNOWN_REF', `Variant ${variantId}`);
        }
      }
      return room;
    });
    clientOf(snapshot.order, content); // throws when the named client is gone
    const { activeRoomIndex } = snapshot;
    if (
      !Number.isInteger(activeRoomIndex) ||
      activeRoomIndex < 0 ||
      activeRoomIndex >= rooms.length
    ) {
      throw new DomainError('UNKNOWN_REF', `Active room ${activeRoomIndex}`);
    }
    return new OrderSession(
      snapshot.order,
      rooms,
      content,
      new Set(snapshot.premiumGrants),
      new Map(snapshot.giftOffers.map((g) => [giftKey(g.slotId, g.zoneId), g])),
      activeRoomIndex,
    );
  }

  get isFinished(): boolean {
    return this.finished;
  }

  get isCleaned(): boolean {
    return this.rooms.every((r) => r.isCleaned);
  }

  /** The room being played: the first one not closed. */
  get activeRoom(): RoomState {
    return this.rooms[this.activeIndex] as RoomState;
  }

  get activeSlot(): SlotId {
    return this.activeRoom.slotId;
  }

  get activeRoomIndex(): number {
    return this.activeIndex;
  }

  get isOnLastRoom(): boolean {
    return this.activeIndex === this.rooms.length - 1;
  }

  /** Rooms before the active one are closed; the rest are still locked, the active one is open. */
  isClosed(slot: SlotId): boolean {
    return this.rooms.findIndex((r) => r.slotId === slot) < this.activeIndex || this.finished;
  }

  /** Hypothesis from the plan: "Done" is enabled once every zone of the room has a variant. */
  canFinishRoom(slot: SlotId): boolean {
    const room = this.room(slot);
    return !this.finished && slot === this.activeSlot && room.isCleaned && room.isFullyFurnished;
  }

  /** "Done" of the last room ends the order; of any other room, only closes it (`closeRoom`). */
  get canFinish(): boolean {
    return this.isOnLastRoom && this.canFinishRoom(this.activeSlot);
  }

  /**
   * How the client looks right now, from the variants the player chose in the room (neutral before
   * the first); the preset zones are not the player's choice and do not count.
   */
  moodOf(slot: SlotId): Emotion {
    const { scoring, emotion } = this.content.economy;
    const preset = new Set(this.presetZones);
    const points = [...this.room(slot).selections()]
      .filter(([zone]) => !preset.has(zone))
      .map(([, id]) => pointsFor(this.fitOf(slot, this.variant(id)), scoring));
    return moodFor(points, scoring, emotion);
  }

  /** The style the client wants in a room of the order (Р7: the rooms of a pair may differ). */
  wishStyleOf(slot: SlotId): StyleId {
    return wishStyleOf(this.order, slot);
  }

  /** Zones that stood furnished from the start (a manual order's `presetZones`): not chosen, not scored. */
  get presetZones(): readonly ZoneId[] {
    return presetZonesOf(this.order, this.content);
  }

  room(slot: SlotId): RoomState {
    const room = this.rooms.find((r) => r.slotId === slot);
    if (!room) throw new DomainError('UNKNOWN_REF', `Slot ${slot} is not in this order`);
    return room;
  }

  reportCleaning(slot: SlotId, taskId: string, progress: number): void {
    this.assertOpen(slot);
    const room = this.room(slot);
    const task = room.task(taskId);
    if (!task) throw new DomainError('UNKNOWN_REF', `Cleaning task ${taskId}`);
    const wasCleaned = room.isCleaned;
    const update = task.report(progress);
    if (update.progressed) {
      this.record({ type: 'CleaningProgressed', slotId: slot, taskId, progress: task.progress });
    }
    if (update.completed) {
      this.record({ type: 'CleaningTaskCompleted', slotId: slot, taskId, kind: task.kind });
      if (!wasCleaned && room.isCleaned) this.record({ type: 'RoomCleaned', slotId: slot });
    }
  }

  /**
   * A rewarded ad was watched in a room that is still being cleaned: every open task of the room
   * is done at once, with the same events as a hand cleaning (the last one ends in `RoomCleaned`).
   * A room with nothing left to clean takes no second ad, so it is paid for once per room. Stars
   * and payout do not depend on how a room was cleaned. Returns how many tasks it closed.
   */
  autoClean(slot: SlotId): number {
    this.assertOpen(slot);
    const open = this.room(slot).tasks.filter((t) => !t.done);
    if (open.length === 0) {
      throw new DomainError('REWARD_UNAVAILABLE', `Room ${slot} has nothing left to clean`);
    }
    this.record({ type: 'RoomAutoCleaned', slotId: slot, closed: open.length });
    for (const task of open) this.reportCleaning(slot, task.id, 1);
    return open.length;
  }

  /**
   * A rewarded ad was watched in a zone: its premium card becomes a gift with the looks to choose
   * from (`recent` are the looks shown lately, kept out while others remain). Opening it again
   * returns the same gift; a zone that already has its premium look takes no second gift.
   */
  openGift(slot: SlotId, zone: ZoneId, recent: readonly VariantId[]): GiftOffer {
    this.assertOpen(slot);
    const room = this.room(slot);
    if (!room.hasZone(zone)) {
      throw new DomainError('VARIANT_MISPLACED', `Zone ${zone} is not in ${slot}`);
    }
    const open = this.gifts.get(giftKey(slot, zone));
    if (open) return open;
    if (this.premiumGrantOf(room.roomType.id, zone)) {
      throw new DomainError('REWARD_UNAVAILABLE', `Zone ${zone} already has its premium look`);
    }
    const options = offerGift(
      { seed: this.order.seed, wishStyleId: this.wishStyleOf(slot) },
      slot,
      room.roomType.id,
      zone,
      this.content,
      recent,
    );
    const gift: GiftOffer = { slotId: slot, zoneId: zone, options: options.map((v) => v.id) };
    this.gifts.set(giftKey(slot, zone), gift);
    this.record({
      type: 'PremiumGiftOpened',
      slotId: slot,
      zoneId: zone,
      options: gift.options,
    });
    return gift;
  }

  /** The gift waiting in a zone of a room, if an ad was watched there and nothing was chosen yet. */
  giftOf(slot: SlotId, zone: ZoneId): GiftOffer | null {
    return this.gifts.get(giftKey(slot, zone)) ?? null;
  }

  /** The player chose one of the looks of a gift: it is theirs for this order, the others are gone. */
  chooseGift(slot: SlotId, zone: ZoneId, id: VariantId): void {
    this.assertOpen(slot);
    const gift = this.gifts.get(giftKey(slot, zone));
    if (!gift) throw new DomainError('REWARD_UNAVAILABLE', `No gift in ${zone}`);
    if (!gift.options.includes(id)) {
      throw new DomainError('VARIANT_MISPLACED', `Variant ${id} is not in the gift`);
    }
    this.grantPremium(id);
    this.gifts.delete(giftKey(slot, zone));
  }

  /** The premium look already unlocked in a zone of a room type, if any. */
  premiumGrantOf(roomTypeId: RoomTypeId, zone: ZoneId): PremiumVariant | null {
    for (const id of this.premiumGrants) {
      const variant = this.variant(id);
      if (
        variant.tier === 'premium' &&
        variant.roomTypeId === roomTypeId &&
        variant.zoneId === zone
      ) {
        return variant;
      }
    }
    return null;
  }

  /** Called after a rewarded ad was watched (the Ads port is driven by the caller). */
  grantPremium(id: VariantId): void {
    this.assertActive();
    const variant = this.variant(id);
    if (variant.tier !== 'premium') {
      throw new DomainError('VARIANT_MISPLACED', `Variant ${id} is not premium`);
    }
    const fits = this.rooms.some(
      (r) => r.roomType.id === variant.roomTypeId && this.wishStyleOf(r.slotId) === variant.styleId,
    );
    if (!fits) {
      throw new DomainError('VARIANT_MISPLACED', `Variant ${id} does not fit this order`);
    }
    if (this.premiumGrants.has(id)) return;
    this.premiumGrants.add(id);
    this.record({ type: 'PremiumGranted', variantId: id });
  }

  isSelectable(variant: Variant, access: VariantAccess): boolean {
    if (variant.tier === 'premium') return this.premiumGrants.has(variant.id);
    return access.isOwned(variant) || variant.styleId === this.order.trialStyleId;
  }

  selectVariant(slot: SlotId, id: VariantId, access: VariantAccess): void {
    this.assertOpen(slot);
    const room = this.room(slot);
    const variant = this.variant(id);
    if (variant.roomTypeId !== room.roomType.id || !room.hasZone(variant.zoneId)) {
      throw new DomainError('VARIANT_MISPLACED', `Variant ${id} does not belong to ${slot}`);
    }
    if (!room.isCleaned) throw new DomainError('ROOM_NOT_CLEANED', `Room ${slot} is still dirty`);
    if (!this.isSelectable(variant, access)) {
      throw new DomainError('VARIANT_LOCKED', `Variant ${id} is not available in this order`);
    }
    const previous = room.selection(variant.zoneId);
    if (previous === id) return;
    room.select(variant.zoneId, id);
    const fit = this.fitOf(slot, variant);
    this.record({
      type: 'VariantSelected',
      slotId: slot,
      zoneId: variant.zoneId,
      variantId: id,
      previousVariantId: previous,
      fit,
      emotion: emotionFor(fit),
    });
  }

  /**
   * "Done" in a room that is not the last: the room is locked for good (no way back) and the next one
   * opens. The last room is closed by `finish`.
   */
  closeRoom(): void {
    this.assertActive();
    if (this.isOnLastRoom) {
      throw new DomainError(
        'ORDER_NOT_READY',
        `Room ${this.activeSlot} is the last: finish the order`,
      );
    }
    const room = this.activeRoom;
    if (!this.canFinishRoom(room.slotId)) {
      throw new DomainError('ORDER_NOT_READY', `Room ${room.slotId}`);
    }
    this.activeIndex++;
    this.record({
      type: 'RoomClosed',
      slotId: room.slotId,
      nextSlotId: this.activeSlot,
      look: this.lookOf(room),
    });
  }

  /**
   * Scores the final state; `streak` is which order in a row of this run it is (Р7: the payout grows
   * by `economy.streak`). Payment, trial and street progress are settled by `settleOrder`.
   */
  finish(streak = 1): OrderResult {
    if (this.finished) throw new DomainError('ORDER_FINISHED', `Order ${this.order.id}`);
    if (!this.canFinish) throw new DomainError('ORDER_NOT_READY', `Order ${this.order.id}`);
    const { scoring } = this.content.economy;
    const preset = new Set(this.presetZones);
    let matched = 0;
    let partial = 0;
    let points = 0;
    let total = 0;
    for (const room of this.rooms) {
      for (const zone of room.roomType.zones) {
        if (preset.has(zone.id)) continue;
        total++;
        const chosen = room.selection(zone.id);
        if (!chosen) continue;
        const fit = this.fitOf(room.slotId, this.variant(chosen));
        if (fit === 'primary' || fit === 'premium') matched++;
        if (fit === 'secondary') partial++;
        points += pointsFor(fit, scoring);
      }
    }
    const { thresholds, multipliers } = this.content.economy.stars;
    const score = scoreOf(points, total);
    const stars = starsFor(score, thresholds);
    const earned = payoutFor(this.order.basePayout, stars, multipliers);
    const bonus = streakBonus(earned, streak, this.content.economy.streak.multipliers);
    const payout = earned + bonus;
    this.record({
      type: 'RoomClosed',
      slotId: this.activeSlot,
      nextSlotId: null,
      look: this.lookOf(this.activeRoom),
    });
    this.finished = true;
    const result: OrderResult = {
      orderId: this.order.id,
      matched,
      partial,
      total,
      score,
      stars,
      payout,
      streak: Math.max(1, Math.floor(streak)),
      streakBonus: bonus,
    };
    this.record({ type: 'OrderFinished', ...result });
    return result;
  }

  /**
   * What each room of the order shows from outside: the palette of its chosen curtains. Premium
   * curtains show as the premium window, whichever of the four palettes they are in.
   */
  windowLooks(): Record<string, PaletteId> {
    const looks: Record<string, PaletteId> = {};
    for (const room of this.rooms) {
      const look = this.lookOf(room);
      if (look) looks[room.slotId] = look;
    }
    return looks;
  }

  /** The looks of the rooms already closed: the hub shows them while the order goes on. */
  closedWindowLooks(): Record<string, PaletteId> {
    const looks: Record<string, PaletteId> = {};
    for (const room of this.rooms) {
      if (!this.isClosed(room.slotId)) continue;
      const look = this.lookOf(room);
      if (look) looks[room.slotId] = look;
    }
    return looks;
  }

  toSnapshot(): OrderSessionSnapshot {
    return {
      order: this.order,
      rooms: this.rooms.map((r) => r.toSnapshot()),
      premiumGrants: [...this.premiumGrants],
      giftOffers: [...this.gifts.values()],
      activeRoomIndex: this.activeIndex,
    };
  }

  private lookOf(room: RoomState): PaletteId | null {
    const chosen = room.selection(WINDOW_ZONE);
    if (!chosen) return null;
    const variant = this.variant(chosen);
    return variant.tier === 'premium' ? PREMIUM_PALETTE : variant.palette;
  }

  private fitOf(slot: SlotId, variant: Variant): StyleFit {
    return fitOf(variant, this.wishStyleOf(slot), this.client().secondaryStyleId);
  }

  private client(): Client {
    // A guest is rebuilt from its seed, so it is built once per session.
    this.clientCache ??= clientOf(this.order, this.content);
    return this.clientCache;
  }

  private variant(id: VariantId): Variant {
    const variant = this.content.variants.get(id);
    if (!variant) throw new DomainError('UNKNOWN_REF', `Variant ${id}`);
    return variant;
  }

  private assertActive(): void {
    if (this.finished) throw new DomainError('ORDER_FINISHED', `Order ${this.order.id}`);
  }

  /** A room takes commands only while it is the active one: closed rooms are locked, later ones not open yet. */
  private assertOpen(slot: SlotId): void {
    this.assertActive();
    this.room(slot);
    if (slot !== this.activeSlot) {
      throw new DomainError('ROOM_LOCKED', `Room ${slot} is not the active room`);
    }
  }
}

/** The first standard variant of a zone in a style, in content order (the preset zones take it). */
export function firstVariantOf(
  content: GameContent,
  roomTypeId: RoomTypeId,
  zone: ZoneId,
  style: StyleId,
): Variant | null {
  for (const variant of content.variants.values()) {
    if (
      variant.tier === 'standard' &&
      variant.roomTypeId === roomTypeId &&
      variant.zoneId === zone &&
      variant.styleId === style
    ) {
      return variant;
    }
  }
  return null;
}

/** The fixed set of cleaning of a manual order (Р6a); generated orders (`gen_*`) have none. */
function fixedCleaningOf(order: Order, content: GameContent): Pick<LayoutOptions, 'fixed'> {
  const fixed = content.manualOrders.find((m) => m.id === order.id)?.cleaning;
  return fixed ? { fixed } : {};
}
