import { layoutDirt } from './cleaning';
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
  type VariantId,
  type ZoneId,
} from './ids';
import type { Order } from './order';
import { pickPremium } from './premium';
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
  type StyleFit,
} from './rules';

/**
 * The zone whose choice is seen from outside: a finished room shows these curtains in its window
 * of the hub (TZ, «Мир и уровни»). Curtains are a shared zone, every room type has them.
 */
export const WINDOW_ZONE = zoneId('curtains');

export interface OrderResult {
  readonly orderId: Order['id'];
  /** Zones where the client got the favorite style. */
  readonly matched: number;
  /** Zones where the client got the "also likes" style (half points by default). */
  readonly partial: number;
  readonly total: number;
  readonly score: number;
  readonly stars: Stars;
  readonly payout: Coins;
}

export interface OrderSessionSnapshot {
  readonly order: Order;
  readonly rooms: readonly RoomStateSnapshot[];
  readonly premiumGrants: readonly VariantId[];
}

/**
 * The order being played. Rules: clean a room first, then choose freely (any zone, any number
 * of times) until "Done"; only the final state is scored.
 */
export class OrderSession extends EventSource {
  private finished = false;
  private clientCache: Client | undefined;

  private constructor(
    readonly order: Order,
    readonly rooms: readonly RoomState[],
    private readonly content: GameContent,
    private readonly premiumGrants: Set<VariantId>,
  ) {
    super();
  }

  static start(order: Order, content: GameContent): OrderSession {
    const rooms = order.rooms.map((slot, index) => {
      const roomType = content.roomTypes.get(slot.roomTypeId);
      if (!roomType) throw new DomainError('UNKNOWN_REF', `Room type ${slot.roomTypeId}`);
      const tasks = layoutDirt(
        roomType,
        deriveSeed(order.seed, index),
        content.economy.cleaning.stainDoneThreshold,
      );
      return new RoomState(slot.id, roomType, tasks);
    });
    const session = new OrderSession(order, rooms, content, new Set());
    session.record({
      type: 'OrderStarted',
      orderId: order.id,
      slotIds: order.rooms.map((r) => r.id),
      wishStyleId: order.wishStyleId,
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
    return new OrderSession(snapshot.order, rooms, content, new Set(snapshot.premiumGrants));
  }

  get isFinished(): boolean {
    return this.finished;
  }

  get isCleaned(): boolean {
    return this.rooms.every((r) => r.isCleaned);
  }

  /** Hypothesis from the plan: "Done" is enabled once every zone of every room has a variant. */
  get canFinish(): boolean {
    return !this.finished && this.rooms.every((r) => r.isCleaned && r.isFullyFurnished);
  }

  /** How the client looks right now, from the variants chosen in the room (neutral before the first). */
  moodOf(slot: SlotId): Emotion {
    const { scoring, emotion } = this.content.economy;
    const points = [...this.room(slot).selections().values()].map((id) =>
      pointsFor(this.fitOf(this.variant(id)), scoring),
    );
    return moodFor(points, scoring, emotion);
  }

  room(slot: SlotId): RoomState {
    const room = this.rooms.find((r) => r.slotId === slot);
    if (!room) throw new DomainError('UNKNOWN_REF', `Slot ${slot} is not in this order`);
    return room;
  }

  reportCleaning(slot: SlotId, taskId: string, progress: number): void {
    this.assertActive();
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

  /** The premium look a rewarded ad would unlock in a zone of a room: the same on every call. */
  premiumFor(slot: SlotId, zone: ZoneId): PremiumVariant {
    const room = this.room(slot);
    if (!room.hasZone(zone)) {
      throw new DomainError('VARIANT_MISPLACED', `Zone ${zone} is not in ${slot}`);
    }
    return pickPremium(this.order, slot, room.roomType.id, zone, this.content);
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
    if (
      variant.styleId !== this.order.wishStyleId ||
      !this.rooms.some((r) => r.roomType.id === variant.roomTypeId)
    ) {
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
    this.assertActive();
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
    const fit = this.fitOf(variant);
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

  /** Scores the final state. Payment, trial and street progress are settled by `settleOrder`. */
  finish(): OrderResult {
    if (this.finished) throw new DomainError('ORDER_FINISHED', `Order ${this.order.id}`);
    if (!this.canFinish) throw new DomainError('ORDER_NOT_READY', `Order ${this.order.id}`);
    const { scoring } = this.content.economy;
    let matched = 0;
    let partial = 0;
    let points = 0;
    let total = 0;
    for (const room of this.rooms) {
      for (const zone of room.roomType.zones) {
        total++;
        const chosen = room.selection(zone.id);
        if (!chosen) continue;
        const fit = this.fitOf(this.variant(chosen));
        if (fit === 'primary' || fit === 'premium') matched++;
        if (fit === 'secondary') partial++;
        points += pointsFor(fit, scoring);
      }
    }
    const { thresholds, multipliers } = this.content.economy.stars;
    const score = scoreOf(points, total);
    const stars = starsFor(score, thresholds);
    const payout = payoutFor(this.order.basePayout, stars, multipliers);
    this.finished = true;
    const result: OrderResult = {
      orderId: this.order.id,
      matched,
      partial,
      total,
      score,
      stars,
      payout,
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
      const chosen = room.selection(WINDOW_ZONE);
      if (!chosen) continue;
      const variant = this.variant(chosen);
      looks[room.slotId] = variant.tier === 'premium' ? PREMIUM_PALETTE : variant.palette;
    }
    return looks;
  }

  toSnapshot(): OrderSessionSnapshot {
    return {
      order: this.order,
      rooms: this.rooms.map((r) => r.toSnapshot()),
      premiumGrants: [...this.premiumGrants],
    };
  }

  private fitOf(variant: Variant): StyleFit {
    return fitOf(variant, this.order.wishStyleId, this.client().secondaryStyleId);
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
}
