import { Catalog } from '../domain/catalog';
import type { GameContent } from '../domain/content';
import { DomainError } from '../domain/errors';
import { drainEvents, type EventSource } from '../domain/events';
import type { SlotId, StyleId, VariantId } from '../domain/ids';
import type { Order } from '../domain/order';
import { issueOrder } from '../domain/order-issuer';
import { OrderSession, type OrderResult } from '../domain/order-session';
import { purchaseStyle, purchaseVariant } from '../domain/purchase';
import { settleOrder } from '../domain/settlement';
import { Street } from '../domain/street';
import { Wallet } from '../domain/wallet';
import type { SaveStore, Unsubscribe } from '../ports';
import type { GameEvent, GameEventListener } from './game-events';
import { describeRoom, type RoomView } from './room-view';
import { CURRENT_SAVE_VERSION, type SaveData } from './save/save-data';
import { SaveService } from './save/save-service';

export interface GameSessionDeps {
  readonly content: GameContent;
  readonly store: SaveStore;
}

/**
 * Use cases of the game. Scenes call these commands and listen to events; every command
 * is synchronous, its result is autosaved in the background through the SaveStore port.
 */
export class GameSession {
  private readonly listeners = new Set<GameEventListener>();
  private saving: Promise<void> = Promise.resolve();

  private constructor(
    private readonly content: GameContent,
    private readonly saves: SaveService,
    private wallet: Wallet,
    private catalogState: Catalog,
    private streetState: Street,
    private completed: number,
    private active: OrderSession | null,
    /** Problems found while loading the save (discarded save, dropped order). */
    readonly startupNotices: readonly GameEvent[],
  ) {}

  static async create({ content, store }: GameSessionDeps): Promise<GameSession> {
    const saves = new SaveService(store);
    const outcome = await saves.load();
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

  /** The screen model of a room of the order in progress (what the room scene draws). */
  roomView(slot: SlotId): RoomView {
    return describeRoom(this.requireActive(), slot, this.catalogState, this.content);
  }

  /** The order the hub shows: the active one, otherwise the next one. Null when the street is done. */
  peekNextOrder(): Order | null {
    return this.active?.order ?? issueOrder(this.completed, this.issueContext());
  }

  // --- commands ---

  /** Starts the next order, or returns the one in progress. Null when the street is finished. */
  startOrder(): Order | null {
    if (this.active) return this.active.order;
    const order = issueOrder(this.completed, this.issueContext());
    if (!order) return null;
    this.active = OrderSession.start(order, this.content);
    this.commit(this.active);
    return order;
  }

  reportCleaning(slot: SlotId, taskId: string, progress: number): void {
    const session = this.requireActive();
    session.reportCleaning(slot, taskId, progress);
    this.commit(session);
  }

  /** Call after the rewarded ad finished; the Ads port itself is driven by the presentation. */
  grantPremiumVariant(variant: VariantId): void {
    const session = this.requireActive();
    session.grantPremium(variant);
    this.commit(session);
  }

  selectVariant(slot: SlotId, variant: VariantId): void {
    const session = this.requireActive();
    session.selectVariant(slot, variant, this.catalogState);
    this.commit(session);
  }

  finishOrder(): OrderResult {
    const session = this.requireActive();
    const result = settleOrder(session, this.wallet, this.catalogState, this.streetState);
    this.completed++;
    this.active = null;
    this.commit(session, this.wallet, this.catalogState, this.streetState);
    return result;
  }

  purchaseStyle(id: StyleId): void {
    purchaseStyle(this.catalogState, this.wallet, id);
    this.commit(this.wallet, this.catalogState);
  }

  purchaseVariant(id: VariantId): void {
    purchaseVariant(this.catalogState, this.wallet, this.content, id);
    this.commit(this.wallet, this.catalogState);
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
  }

  /** Resolves when every save queued so far has been written (or has failed and been reported). */
  flush(): Promise<void> {
    return this.saving;
  }

  snapshot(): SaveData {
    return {
      version: CURRENT_SAVE_VERSION,
      wallet: this.wallet.toSnapshot(),
      catalog: this.catalogState.toSnapshot(),
      street: this.streetState.toSnapshot(),
      ordersCompleted: this.completed,
      activeOrder: this.active?.toSnapshot() ?? null,
    };
  }

  // --- internals ---

  private issueContext() {
    return { content: this.content, catalog: this.catalogState, street: this.streetState };
  }

  private requireActive(): OrderSession {
    if (!this.active) throw new DomainError('ORDER_NOT_READY', 'No order in progress');
    return this.active;
  }

  /** Publishes what the aggregates recorded; saves unless it was only cleaning progress. */
  private commit(...sources: EventSource[]): void {
    const events = drainEvents(...sources);
    for (const event of events) this.publish(event);
    if (events.some((e) => e.type !== 'CleaningProgressed')) this.persist();
  }

  private persist(): void {
    const data = this.snapshot();
    this.saving = this.saving
      .then(() => this.saves.save(data))
      .catch((error: unknown) => {
        this.publish({
          type: 'SaveFailed',
          message: error instanceof Error ? error.message : String(error),
        });
      });
  }

  private publish(event: GameEvent): void {
    this.listeners.forEach((listener) => listener(event));
  }
}
