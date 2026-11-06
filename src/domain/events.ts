import type {
  Coins,
  Emotion,
  HouseId,
  OrderId,
  PaletteId,
  SlotId,
  Stars,
  StyleId,
  ThemeId,
  VariantId,
  ZoneId,
} from './ids';
import type { DirtKind } from './content';
import type { StyleFit } from './rules';

/** Facts the domain announces; presentation subscribes and animates (rule 4 in CLAUDE.md). */
export type DomainEvent =
  | {
      readonly type: 'OrderStarted';
      readonly orderId: OrderId;
      readonly slotIds: readonly SlotId[];
      /** The style each room wants, in the order of `slotIds` (Р7). */
      readonly wishStyleIds: readonly StyleId[];
      readonly trialStyleId: StyleId | null;
    }
  | {
      readonly type: 'CleaningProgressed';
      readonly slotId: SlotId;
      readonly taskId: string;
      readonly progress: number;
    }
  | {
      readonly type: 'CleaningTaskCompleted';
      readonly slotId: SlotId;
      readonly taskId: string;
      readonly kind: DirtKind;
    }
  | { readonly type: 'RoomCleaned'; readonly slotId: SlotId }
  | {
      /** A watched ad cleaned the rest of the room at once; it comes before the closing `RoomCleaned`. */
      readonly type: 'RoomAutoCleaned';
      readonly slotId: SlotId;
      readonly closed: number;
    }
  | {
      /** "Done" was pressed in a room: it is locked for good and the next one (if any) opens. */
      readonly type: 'RoomClosed';
      readonly slotId: SlotId;
      readonly nextSlotId: SlotId | null;
      /** Palette of the curtains the room was closed with, if it has any (the hub window shows it). */
      readonly look: PaletteId | null;
    }
  | {
      /** A rewarded ad was watched in a zone: its premium card is now a gift with these looks inside. */
      readonly type: 'PremiumGiftOpened';
      readonly slotId: SlotId;
      readonly zoneId: ZoneId;
      readonly options: readonly VariantId[];
    }
  | { readonly type: 'PremiumGranted'; readonly variantId: VariantId }
  | {
      readonly type: 'VariantSelected';
      readonly slotId: SlotId;
      readonly zoneId: ZoneId;
      readonly variantId: VariantId;
      readonly previousVariantId: VariantId | null;
      readonly fit: StyleFit;
      readonly emotion: Emotion;
    }
  | {
      readonly type: 'OrderFinished';
      readonly orderId: OrderId;
      readonly matched: number;
      readonly partial: number;
      readonly total: number;
      readonly score: number;
      readonly stars: Stars;
      readonly payout: Coins;
      readonly streak: number;
      readonly streakBonus: Coins;
    }
  | { readonly type: 'WalletCredited'; readonly amount: Coins; readonly balance: Coins }
  | { readonly type: 'WalletDebited'; readonly amount: Coins; readonly balance: Coins }
  | { readonly type: 'TrialConsumed'; readonly styleId: StyleId }
  | { readonly type: 'StylePurchaseOffered'; readonly styleId: StyleId; readonly price: Coins }
  | { readonly type: 'StylePurchased'; readonly styleId: StyleId; readonly price: Coins }
  | { readonly type: 'VariantPurchased'; readonly variantId: VariantId; readonly price: Coins }
  /** A variant came free with the parcel of a run (Р7, `sessionGift`). */
  | { readonly type: 'VariantGranted'; readonly variantId: VariantId }
  | { readonly type: 'ThemePurchased'; readonly themeId: ThemeId; readonly price: Coins }
  | { readonly type: 'ThemeSelected'; readonly themeId: ThemeId }
  | {
      readonly type: 'RoomSlotCompleted';
      readonly houseId: HouseId;
      readonly slotId: SlotId;
      /** Palette of the curtains the room was finished with, if it has any. */
      readonly look: PaletteId | null;
    }
  | { readonly type: 'HouseCompleted'; readonly houseId: HouseId }
  | { readonly type: 'HouseOpened'; readonly houseId: HouseId }
  | { readonly type: 'StreetCompleted' };

export type DomainEventType = DomainEvent['type'];

/** Base for aggregates: records events while handling a command, caller drains them afterwards. */
export abstract class EventSource {
  private pending: DomainEvent[] = [];

  protected record(event: DomainEvent): void {
    this.pending.push(event);
  }

  pullEvents(): DomainEvent[] {
    const events = this.pending;
    this.pending = [];
    return events;
  }
}

/** Drains several aggregates in the given order, which is the order subscribers see. */
export function drainEvents(...sources: readonly EventSource[]): DomainEvent[] {
  return sources.flatMap((source) => source.pullEvents());
}
