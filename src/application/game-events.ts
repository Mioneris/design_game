import type { DomainEvent } from '../domain/events';
import type { Coins, OrderId } from '../domain/ids';

/** Application-level notices on top of the domain events. */
export type ApplicationEvent =
  | { readonly type: 'SaveFailed'; readonly message: string }
  | { readonly type: 'SaveDiscarded'; readonly reason: string }
  | { readonly type: 'ActiveOrderDropped'; readonly reason: string }
  /** The rewarded ad doubled the payout of the order just finished: `bonus` was paid on top. */
  | { readonly type: 'PayoutDoubled'; readonly orderId: OrderId; readonly bonus: Coins };

export type GameEvent = DomainEvent | ApplicationEvent;
export type GameEventListener = (event: GameEvent) => void;
