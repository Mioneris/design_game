import { Catalog } from '../domain/catalog';
import type { GameContent } from '../domain/content';
import { DomainError } from '../domain/errors';
import { drainEvents, type EventSource } from '../domain/events';
import type { Coins, HouseId, SlotId, StyleId, ThemeId, VariantId, ZoneId } from '../domain/ids';
import type { GiftOffer } from '../domain/premium';
import type { Order } from '../domain/order';
import { issueOrder } from '../domain/order-issuer';
import { OrderSession, type OrderResult } from '../domain/order-session';
import { purchaseStyle, purchaseTheme, purchaseVariant } from '../domain/purchase';
import { rewardBonus } from '../domain/rules';
import { settleOrder } from '../domain/settlement';
import { Street } from '../domain/street';
import { Wallet } from '../domain/wallet';
import type { SaveStore, SaveUrgency, Unsubscribe } from '../ports';
import { shouldShowInterstitial } from './ads-policy';
import type { GameEvent, GameEventListener } from './game-events';
import { describeCatalog, type CatalogView } from './catalog-view';
import { describeGoal, type GoalView } from './goal';
import { describeHub, type HubView } from './hub-view';
import { describeRoom, type RoomView } from './room-view';
import { CURRENT_SAVE_VERSION, type SaveData } from './save/save-data';
import { isKeyMoment } from './save/save-urgency';
import { SaveService, type LoadOutcome } from './save/save-service';
import { DEFAULT_SETTINGS, type Settings } from './settings';
import type { Mechanic } from './dirt-mechanics';
import type { TutorialSnapshot } from './tutorial';

/** The order the player has just finished, while the result screen can still offer the rewarded ×2. */
interface Settlement {
  readonly orderId: OrderResult['orderId'];
  readonly payout: Coins;
  doubled: boolean;
}

/** The result screen invites the player to buy the style they have just tried for free. */
export interface StyleOffer {
  readonly styleId: StyleId;
  readonly price: Coins;
}

/** Looks kept in the save as "shown lately" (the memory of a gift never asks for more). */
const RECENT_KEPT = 64;

export interface GameSessionDeps {
  readonly content: GameContent;
  readonly store: SaveStore;
}

/** Trouble with the save that the player is told about: it could not be read, or not written. */
export type SaveAlert = 'failed' | 'discarded';

/**
 * Use cases of the game. Scenes call these commands and listen to events; every command
 * is synchronous, its result is autosaved in the background through the SaveStore port.
 */
export class GameSession {
  private readonly listeners = new Set<GameEventListener>();
  private saving: Promise<void> = Promise.resolve();
  /** Not saved: set while writes keep failing, so a streak of failures is reported once. */
  private saveFailing = false;
  /** Not saved: cleaning progress changed since the last write (it is not written on every stroke). */
  private unsaved = false;
  /** Not saved: a problem with the save the player has not been told about yet. */
  private saveAlert: SaveAlert | null = null;
  /** Not saved: the offer lives as long as the result screen (a reload forfeits it). */
  private settlement: Settlement | null = null;
  /** Not saved either: the invitation to buy the style whose trial the last order spent. */
  private offer: StyleOffer | null = null;

  private constructor(
    private readonly content: GameContent,
    private readonly saves: SaveService,
    private wallet: Wallet,
    private catalogState: Catalog,
    private streetState: Street,
    private completed: number,
    private active: OrderSession | null,
    private tutorial: TutorialSnapshot,
    private prefs: Settings,
    /** Premium looks offered lately, oldest first (saved): the next gifts leave them out. */
    private recent: VariantId[],
    /** Problems found while loading the save (discarded save, dropped order). */
    readonly startupNotices: readonly GameEvent[],
  ) {
    if (startupNotices.some((e) => e.type === 'SaveFailed')) {
      this.saveFailing = true;
      this.saveAlert = 'failed';
    } else if (startupNotices.some((e) => e.type === 'SaveDiscarded')) {
      this.saveAlert = 'discarded';
    }
  }

  static async create({ content, store }: GameSessionDeps): Promise<GameSession> {
    const saves = new SaveService(store);
    let outcome: LoadOutcome;
    try {
      outcome = await saves.load();
    } catch (error) {
      // Storage is blocked or broken: play on without a save instead of a dead start screen.
      const message = error instanceof Error ? error.message : String(error);
      return GameSession.fresh(content, saves, [{ type: 'SaveFailed', message }]);
    }
    if (outcome.kind !== 'loaded') {
      const notices: GameEvent[] =
        outcome.kind === 'discarded' ? [{ type: 'SaveDiscarded', reason: outcome.reason }] : [];
      return GameSession.fresh(content, saves, notices);
    }
    const { data } = outcome;
    const notices: GameEvent[] = [];
    let active: OrderSession | null = null;
    if (data.activeOrder) {
      try {
        active = OrderSession.restore(data.activeOrder, content);
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        notices.push({ type: 'ActiveOrderDropped', reason: error.message });
      }
    }
    return new GameSession(
      content,
      saves,
      Wallet.restore(data.wallet),
      Catalog.restore(content, data.catalog),
      Street.restore(content, data.street),
      data.ordersCompleted,
      active,
      data.tutorial,
      data.settings,
      [...data.premiumRecent],
      notices,
    );
  }

  private static fresh(
    content: GameContent,
    saves: SaveService,
    notices: readonly GameEvent[],
  ): GameSession {
    return new GameSession(
      content,
      saves,
      new Wallet(content.economy.startingCoins),
      Catalog.initial(content),
      Street.initial(content),
      0,
      null,
      { done: false },
      DEFAULT_SETTINGS,
      [],
      notices,
    );
  }

  subscribe(listener: GameEventListener): Unsubscribe {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // --- read side ---

  get balance(): number {
    return this.wallet.balance;
  }

  /** Sound and language as the player set them; a reset of the save leaves them alone. */
  get settings(): Settings {
    return this.prefs;
  }

  get ordersCompleted(): number {
    return this.completed;
  }

  get catalog(): Catalog {
    return this.catalogState;
  }

  get street(): Street {
    return this.streetState;
  }

  get activeOrder(): OrderSession | null {
    return this.active;
  }

  /** Gestures the player has done in this session (not saved): their hint shows until then. */
  private readonly learned = new Set<Mechanic>();

  get learnedGestures(): ReadonlySet<Mechanic> {
    return this.learned;
  }

  learnGesture(mechanic: Mechanic): void {
    this.learned.add(mechanic);
  }

  /** The first order is still being played with the finger hint (it ends with that order). */
  get tutorialActive(): boolean {
    return !this.tutorial.done;
  }

  /** The screen model of a room of the order in progress (what the room scene draws). */
  roomView(slot: SlotId): RoomView {
    return describeRoom(this.requireActive(), slot, this.catalogState, this.content);
  }

  /** The order the hub shows: the active one, otherwise the next one. Null when the street is done. */
  peekNextOrder(): Order | null {
    return this.active?.order ?? issueOrder(this.completed, this.issueContext());
  }

  /**
   * The hub screen model: the current house, or `focus` (the house just finished). The card shows
   * the order in progress, otherwise the next one.
   */
  hubView(focus?: HouseId): HubView {
    return describeHub(
      {
        balance: this.wallet.balance,
        street: this.streetState,
        order: this.peekNextOrder(),
        resume: this.active !== null,
        content: this.content,
        closed: this.closedRooms(),
        theme: this.catalogState.theme,
      },
      focus,
    );
  }

  /** The catalog screen model; `focus` is the style shown first (the one a lock or an offer names). */
  catalogView(focus?: StyleId): CatalogView {
    return describeCatalog(this.catalogState, this.content, this.wallet.balance, focus);
  }

  /** The goal bar of the hub: how far the coins are from the nearest purchase they do not yet cover. */
  goalView(): GoalView | null {
    // Hidden in the hub by decision of 30.10.2026 (TZ, «Полоска цели»); the rule itself stays for `sim`.
    if (!this.content.economy.goal.visible) return null;
    return describeGoal(this.catalogState, this.content, this.wallet.balance);
  }

  /** Invitation to buy a tried style, until it is bought or the next order starts; null otherwise. */
  get styleOffer(): StyleOffer | null {
    return this.offer && !this.catalogState.isStyleUnlocked(this.offer.styleId) ? this.offer : null;
  }

  /** What the rewarded ad would add to the order just finished; null when there is no offer. */
  get rewardOffer(): { readonly orderId: OrderResult['orderId']; readonly bonus: Coins } | null {
    const last = this.settlement;
    if (!last || last.doubled) return null;
    const bonus = rewardBonus(last.payout, this.content.economy.rewarded.payoutMultiplier);
    return bonus > 0 ? { orderId: last.orderId, bonus } : null;
  }

  /** An interstitial follows the order just finished (frequency: economy.json → ads). */
  get interstitialDue(): boolean {
    return shouldShowInterstitial(this.completed, this.content.economy.ads.interstitialEveryOrders);
  }

  // --- commands ---

  /** Starts the next order, or returns the one in progress. Null when the street is finished. */
  startOrder(): Order | null {
    if (this.active) return this.active.order;
    this.offer = null;
    const order = issueOrder(this.completed, this.issueContext());
    if (!order) return null;
    this.active = OrderSession.start(order, this.content, !this.tutorial.done);
    this.commit(this.active);
    return order;
  }

  reportCleaning(slot: SlotId, taskId: string, progress: number): void {
    const session = this.requireActive();
    session.reportCleaning(slot, taskId, progress);
    this.commit(session);
  }

  /**
   * Call after the rewarded ad of the auto-clean button was watched (the Ads port is driven by the
   * presentation): the room's open cleaning tasks are all done at once. Not in the tutorial order,
   * where the player cleans by hand. Returns how many tasks it closed.
   */
  autoCleanRoom(slot: SlotId): number {
    if (this.tutorial.done === false) {
      throw new DomainError('REWARD_UNAVAILABLE', 'The tutorial order is cleaned by hand');
    }
    const session = this.requireActive();
    const closed = session.autoClean(slot);
    this.commit(session);
    return closed;
  }

  /**
   * Call after the rewarded ad of a premium card was watched (the Ads port is driven by the
   * presentation): the card becomes a gift with the looks to choose from. Opening it again returns
   * the same gift.
   */
  openGift(slot: SlotId, zone: ZoneId): GiftOffer {
    const session = this.requireActive();
    const gift = session.openGift(slot, zone, this.recent);
    this.commit(session);
    return gift;
  }

  /** The gift waiting in a zone (watched ad, nothing chosen yet), if any. */
  giftOf(slot: SlotId, zone: ZoneId): GiftOffer | null {
    return this.requireActive().giftOf(slot, zone);
  }

  /** The player chose one look of the gift: it is theirs for this order and is put in the zone. */
  chooseGift(slot: SlotId, zone: ZoneId, variant: VariantId): void {
    const session = this.requireActive();
    session.chooseGift(slot, zone, variant);
    session.selectVariant(slot, variant, this.catalogState);
    this.commit(session);
  }

  selectVariant(slot: SlotId, variant: VariantId): void {
    const session = this.requireActive();
    session.selectVariant(slot, variant, this.catalogState);
    this.commit(session);
  }

  /**
   * "Done" in a room that is not the last of the order: the room is closed for good, its window in
   * the hub takes the look of its curtains, and the next room opens. The save is written here, so
   * leaving after this lands in the next room.
   */
  finishRoom(): void {
    const session = this.requireActive();
    session.closeRoom();
    this.commit(session);
  }

  /** "Done" in the last room (the only one of a single-room order): scores and pays the order. */
  finishOrder(): OrderResult {
    const session = this.requireActive();
    const result = settleOrder(session, this.wallet, this.catalogState, this.streetState);
    this.completed++;
    this.active = null;
    this.tutorial = { done: true };
    this.settlement = { orderId: result.orderId, payout: result.payout, doubled: false };
    this.commit(session, this.wallet, this.catalogState, this.streetState);
    return result;
  }

  /**
   * Call after the rewarded ad of the result screen was watched (the Ads port is driven by the
   * presentation). Pays the extra payout once; returns how much was paid.
   */
  doubleLastPayout(): Coins {
    const offer = this.rewardOffer;
    if (!offer || !this.settlement) {
      throw new DomainError('REWARD_UNAVAILABLE', 'No finished order to double the payout of');
    }
    this.settlement.doubled = true;
    this.wallet.credit(offer.bonus);
    this.commit(this.wallet);
    this.publish({ type: 'PayoutDoubled', orderId: offer.orderId, bonus: offer.bonus });
    this.persist('now'); // the rewarded ad paid out: not a moment to lose
    return offer.bonus;
  }

  updateSettings(patch: Partial<Settings>): void {
    const next = { ...this.prefs, ...patch };
    if (next.sound === this.prefs.sound && next.language === this.prefs.language) return;
    this.prefs = next;
    this.publish({ type: 'SettingsChanged', settings: next });
    this.persist('lazy');
  }

  purchaseStyle(id: StyleId): void {
    purchaseStyle(this.catalogState, this.wallet, id);
    this.commit(this.wallet, this.catalogState);
  }

  /** Buys a world theme and puts it on (the hub plays the gift); throws when the wallet cannot pay. */
  purchaseTheme(id: ThemeId): void {
    purchaseTheme(this.catalogState, this.wallet, id);
    this.commit(this.wallet, this.catalogState);
  }

  /** Puts on a theme the player has: free. */
  selectTheme(id: ThemeId): void {
    this.catalogState.selectTheme(id);
    this.commit(this.catalogState);
  }

  /** The world theme the hub is shown in. */
  get theme(): ThemeId {
    return this.catalogState.theme;
  }

  purchaseVariant(id: VariantId): void {
    purchaseVariant(this.catalogState, this.wallet, this.content, id);
    this.commit(this.wallet, this.catalogState);
  }

  /** Dev panel "+500 coins": lets the catalog be tried without playing for the money. */
  grantCoins(amount: Coins): void {
    this.wallet.credit(amount);
    this.commit(this.wallet);
  }

  /**
   * Dev panel "finish house": every room of the open house counts as done and the street moves on to
   * the next house, so that a house can be seen finished without playing all its orders. An order
   * in progress is dropped; the tutorial counts as passed.
   */
  devFinishHouse(): void {
    const open = this.streetState.openSlots();
    if (open.length === 0) return;
    this.active = null;
    this.settlement = null;
    this.completed++;
    this.tutorial = { done: true };
    this.streetState.completeSlots(open.map((s) => s.id));
    this.commit(this.streetState);
  }

  /** Dev panel: puts on a theme without paying for it (the hub shows it after a reload, without the gift). */
  devSetTheme(id: ThemeId): void {
    if (!this.catalogState.isThemeUnlocked(id)) this.catalogState.unlockTheme(id, 0);
    else this.catalogState.selectTheme(id);
    this.commit(this.catalogState);
  }

  /** Dev panel "reset save": waits for pending writes, wipes the store, starts from scratch. */
  async reset(): Promise<void> {
    await this.flush();
    await this.saves.clear();
    this.wallet = new Wallet(this.content.economy.startingCoins);
    this.catalogState = Catalog.initial(this.content);
    this.streetState = Street.initial(this.content);
    this.completed = 0;
    this.active = null;
    this.tutorial = { done: false };
    this.learned.clear();
    this.settlement = null;
    this.offer = null;
    this.recent = [];
  }

  /** Resolves when every save queued so far has been written (or has failed and been reported). */
  flush(): Promise<void> {
    // A batching store holds lazy saves back; ask it to write them now.
    const stored = this.saves.flush().catch(() => undefined);
    return Promise.all([stored, this.saving]).then(() => undefined);
  }

  snapshot(): SaveData {
    return {
      version: CURRENT_SAVE_VERSION,
      wallet: this.wallet.toSnapshot(),
      catalog: this.catalogState.toSnapshot(),
      street: this.streetState.toSnapshot(),
      ordersCompleted: this.completed,
      activeOrder: this.active?.toSnapshot() ?? null,
      tutorial: this.tutorial,
      settings: this.prefs,
      premiumRecent: [...this.recent],
    };
  }

  // --- internals ---

  private issueContext() {
    return { content: this.content, catalog: this.catalogState, street: this.streetState };
  }

  /** Slot -> palette of the curtains, for the rooms of the order in progress that are closed. */
  private closedRooms(): Record<string, string | null> {
    const closed: Record<string, string | null> = {};
    if (!this.active) return closed;
    const looks = this.active.closedWindowLooks();
    for (const room of this.active.rooms) {
      if (this.active.isClosed(room.slotId)) closed[room.slotId] = looks[room.slotId] ?? null;
    }
    return closed;
  }

  private requireActive(): OrderSession {
    if (!this.active) throw new DomainError('ORDER_NOT_READY', 'No order in progress');
    return this.active;
  }

  /**
   * Publishes what the aggregates recorded. Key moments are written at once, other changes are
   * handed over lazily, cleaning progress alone only marks the save dirty (written on `saveNow`).
   */
  private commit(...sources: EventSource[]): void {
    const events = drainEvents(...sources);
    for (const event of events) {
      if (event.type === 'StylePurchaseOffered') {
        this.offer = { styleId: event.styleId, price: event.price };
      }
      if (event.type === 'PremiumGiftOpened') this.remember(event.options);

      this.publish(event);
    }
    if (events.some(isKeyMoment)) this.persist('now');
    else if (events.some((e) => e.type !== 'CleaningProgressed')) this.persist('lazy');
    else if (events.length > 0) this.unsaved = true;
  }

  /** Keeps the looks of the gifts opened lately, as many as the longest memory asks for. */
  private remember(options: readonly VariantId[]): void {
    this.recent = [...this.recent, ...options].slice(-RECENT_KEPT);
  }

  /** What the player should hear about the save, once: the next scene to start shows it. */
  takeSaveAlert(): SaveAlert | null {
    const alert = this.saveAlert;
    this.saveAlert = null;
    return alert;
  }

  /**
   * Writes what the autosave skipped (cleaning progress). The page is being hidden or closed, and
   * the browser may not come back to it: call it then.
   */
  saveNow(): void {
    if (this.unsaved) this.persist('now');
  }

  /**
   * Hands the save to the store at once, not after the previous write: a store that batches its
   * writes (Bridge, R4) resolves a save only once it is written, so waiting for it here put every
   * save of a burst seconds behind the one before, and a reload lost the tail (Р3, release-audit).
   * The store keeps the order of the calls; `flush()` waits for all of them.
   */
  private persist(urgency: SaveUrgency): void {
    this.unsaved = false;
    const data = this.snapshot();
    // Handed over in this very tick: `flush()` right after must find the save in the store.
    let handed: Promise<void>;
    try {
      handed = this.saves.save(data, urgency);
    } catch (error) {
      handed = Promise.reject(error);
    }
    const write = handed
      .then(() => {
        this.saveFailing = false;
      })
      .catch((error: unknown) => {
        // One alert per streak of failures, not one per write.
        if (this.saveFailing) return;
        this.saveFailing = true;
        this.saveAlert = 'failed';
        this.publish({
          type: 'SaveFailed',
          message: error instanceof Error ? error.message : String(error),
        });
      });
    this.saving = Promise.all([this.saving, write]).then(() => undefined);
  }

  private publish(event: GameEvent): void {
    this.listeners.forEach((listener) => listener(event));
  }
}
