import type { GameContent } from '../domain/content';
import type { OrderId, SlotId } from '../domain/ids';
import type { OrderSession } from '../domain/order-session';
import type { AdResult, Analytics, AnalyticsData, Unsubscribe } from '../ports';
import type { GameEvent } from './game-events';
import type { GameSession } from './game-session';
import type { TutorialStep } from './tutorial';

/**
 * The closed list of event names (Р6c). Names never change and never carry a value: whatever
 * varies goes into the data, so the platform's aggregates stay bounded.
 */
export const ANALYTICS_EVENTS = [
  'load_stage',
  'tutorial_step',
  'order_started',
  'room_cleaned',
  'room_closed',
  'order_finished',
  'hub_opened',
  'next_order_tapped',
  'catalog_opened',
  'item_bought',
  'ad_finished',
  'performance_sample',
] as const;
export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number];

/** Stages of the start after Bridge (the `markLoad` marks they come from: presentation). */
export type LoadStage = 'session' | 'atlases' | 'hub_or_flyin_started' | 'ready';
/** How the hub was reached: after the result, back from the room, at the start of the game. */
export type HubSource = 'result' | 'back' | 'start';
/** Where the catalog was opened from. */
export type CatalogSource = 'hub' | 'tray_lock' | 'result_offer';
/** Where an ad was asked for. */
export type AdPlacement = 'interstitial' | 'double_payout' | 'premium' | 'auto_clean';

/** The steps of the tutorial the funnel shows; the others (`pull`, `break`) are later gestures. */
const TRACKED_STEPS: ReadonlySet<TutorialStep> = new Set(['drag', 'erase', 'pick', 'done']);

/**
 * At most this many events per order (from its `order_started` to the next one), not counting
 * `ad_finished` and `performance_sample`. The progress of an order takes at most 10 (2 rooms, or
 * the tutorial with its 4 steps and the `ready` of the start); what the player does around it
 * (hub, catalog, purchases) takes the rest and is dropped beyond it.
 */
export const ORDER_EVENT_LIMIT = 15;
const AROUND_ORDER_LIMIT = 5;
const UNCOUNTED: ReadonlySet<AnalyticsEventName> = new Set(['ad_finished', 'performance_sample']);
const AROUND_ORDER: ReadonlySet<AnalyticsEventName> = new Set([
  'hub_opened',
  'catalog_opened',
  'item_bought',
]);

/** Active play time in ms (`ActiveClock`): durations leave out pauses, ads and a hidden page. */
export interface PlayTime {
  elapsedMs(): number;
}

interface RoomTrack {
  readonly room: string;
  readonly tasks: number;
  readonly zones: number;
  cleaningFrom: number | null;
  closingFrom: number | null;
  auto: boolean;
}

interface OrderTrack {
  readonly orderId: OrderId;
  readonly common: AnalyticsData;
  readonly startedAt: number;
  readonly rooms: Map<SlotId, RoomTrack>;
  finished: boolean;
}

/**
 * Turns what happens in the game into analytics (Р6c): domain events through `session.subscribe`,
 * and what only a scene knows through the methods below (the scenes only call them). It holds no
 * Phaser and no text: names from `ANALYTICS_EVENTS`, flat data, no seed, player id or free text.
 * Nothing here may break the game: every failure is swallowed.
 */
export class ProgressTracker {
  private order: OrderTrack | null = null;
  /** Orders started or resumed in this page session. */
  private sessionOrders = 0;
  /** Events of the current order span, all of them and the ones around the order. */
  private spanCount = 0;
  private aroundCount = 0;
  private readonly stages = new Set<LoadStage>();
  private readonly steps = new Set<TutorialStep>();
  private readonly unsubscribe: Unsubscribe;

  constructor(
    private readonly session: GameSession,
    private readonly content: GameContent,
    private readonly analytics: Analytics,
    private readonly clock: PlayTime,
  ) {
    this.unsubscribe = session.subscribe((event) => this.safely(() => this.onEvent(event)));
  }

  dispose(): void {
    this.unsubscribe();
  }

  // --- what the scenes report ---

  /** A stage of the start was reached, `ms` after the navigation began; once per stage. */
  loadStage(stage: LoadStage, ms: number): void {
    this.safely(() => {
      if (this.stages.has(stage)) return;
      this.stages.add(stage);
      this.send('load_stage', { stage, ms: Math.max(0, Math.round(ms)) });
    });
  }

  /** The step the hint shows in the tutorial order; each tracked step goes once. */
  tutorialStep(step: TutorialStep | null): void {
    this.safely(() => {
      if (!step || !TRACKED_STEPS.has(step) || this.steps.has(step)) return;
      if (!this.session.tutorialActive) return;
      this.steps.add(step);
      this.send('tutorial_step', { step });
    });
  }

  /**
   * The room of the order is on screen and can be played. An order the session already had (from
   * the save) starts being tracked here as resumed; the room's cleaning (or, when it is clean,
   * the choosing) is timed from its first showing.
   */
  roomShown(): void {
    this.safely(() => {
      const active = this.session.activeOrder;
      if (!active) return;
      if (!this.order || this.order.orderId !== active.order.id || this.order.finished) {
        this.begin(active, true);
      }
      const track = this.order?.rooms.get(active.activeSlot);
      const room = active.rooms.find((r) => r.slotId === active.activeSlot);
      if (!track || !room) return;
      const now = this.clock.elapsedMs();
      if (!room.isCleaned) track.cleaningFrom ??= now;
      else track.closingFrom ??= now;
    });
  }

  hubOpened(source: HubSource): void {
    this.safely(() => this.send('hub_opened', { source }));
  }

  /** The player started the next order from the hub (not the one in progress). */
  nextOrderTapped(): void {
    this.safely(() => {
      // The order in progress goes on; a finished street has no next one.
      if (this.session.activeOrder || !this.session.peekNextOrder()) return;
      this.send('next_order_tapped', { order_index: this.session.ordersCompleted + 1 });
    });
  }

  catalogOpened(source: CatalogSource): void {
    this.safely(() => this.send('catalog_opened', { source }));
  }

  /** How an ad ended; Bridge counts the shows itself, this is the place and the outcome. */
  adFinished(placement: AdPlacement, result: AdResult): void {
    this.safely(() => this.send('ad_finished', { placement, result }));
  }

  // --- domain events ---

  private onEvent(event: GameEvent): void {
    switch (event.type) {
      case 'OrderStarted': {
        const active = this.session.activeOrder;
        if (active) this.begin(active, false);
        return;
      }
      case 'RoomAutoCleaned': {
        const track = this.order?.rooms.get(event.slotId);
        if (track) track.auto = true;
        return;
      }
      case 'RoomCleaned':
        return this.roomCleaned(event.slotId);
      case 'RoomClosed':
        return this.roomClosed(event.slotId);
      case 'OrderFinished': {
        const order = this.order;
        if (!order || order.orderId !== event.orderId || order.finished) return;
        order.finished = true;
        this.send('order_finished', {
          ...order.common,
          stars: event.stars,
          duration_sec: this.secondsSince(order.startedAt),
        });
        return;
      }
      case 'StylePurchased':
        return this.send('item_bought', { kind: 'style', price: event.price });
      case 'VariantPurchased':
        return this.send('item_bought', { kind: 'variant', price: event.price });
      case 'ThemePurchased':
        return this.send('item_bought', { kind: 'theme', price: event.price });
      default:
    }
  }

  private begin(active: OrderSession, resumed: boolean): void {
    const { order } = active;
    this.sessionOrders++;
    const common: AnalyticsData = {
      order_key: this.content.manualOrders.some((m) => m.id === order.id) ? order.id : 'generated',
      order_index: this.session.ordersCompleted + 1,
      session_order_index: this.sessionOrders,
      is_tutorial: this.session.tutorialActive,
    };
    const rooms = new Map<SlotId, RoomTrack>();
    for (const room of active.rooms) {
      rooms.set(room.slotId, {
        room: room.roomType.id,
        tasks: room.tasks.length,
        zones: room.roomType.zones.length,
        cleaningFrom: null,
        closingFrom: null,
        auto: false,
      });
    }
    this.order = {
      orderId: order.id,
      common,
      startedAt: this.clock.elapsedMs(),
      rooms,
      finished: false,
    };
    this.spanCount = 0;
    this.aroundCount = 0;
    this.send('order_started', { ...common, rooms: order.rooms.length, resumed });
  }

  private roomCleaned(slot: SlotId): void {
    const order = this.order;
    const track = order?.rooms.get(slot);
    if (!order || !track) return;
    this.send('room_cleaned', {
      ...order.common,
      room: track.room,
      tasks: track.tasks,
      auto: track.auto,
      duration_sec: this.secondsSince(track.cleaningFrom ?? order.startedAt),
    });
    track.closingFrom = this.clock.elapsedMs();
  }

  private roomClosed(slot: SlotId): void {
    const order = this.order;
    const track = order?.rooms.get(slot);
    if (!order || !track) return;
    this.send('room_closed', {
      ...order.common,
      room: track.room,
      zones: track.zones,
      duration_sec: this.secondsSince(track.closingFrom ?? order.startedAt),
    });
  }

  private secondsSince(from: number): number {
    return Math.max(0, Math.round((this.clock.elapsedMs() - from) / 1000));
  }

  /** The budget of an order: what is around it goes first, the order's own progress stays. */
  private send(name: AnalyticsEventName, data: AnalyticsData): void {
    if (!UNCOUNTED.has(name)) {
      if (this.spanCount >= ORDER_EVENT_LIMIT) return;
      if (AROUND_ORDER.has(name)) {
        if (this.aroundCount >= AROUND_ORDER_LIMIT) return;
        this.aroundCount++;
      }
      this.spanCount++;
    }
    this.analytics.track(name, data);
  }

  private safely(run: () => void): void {
    try {
      run();
    } catch {
      /* analytics never break the game */
    }
  }
}
