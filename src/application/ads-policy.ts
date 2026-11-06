/** What is known when the player asks to start an order (Р7, «Реклама перед заказом»). */
export interface OrderStartState {
  /** The order goes on from where it was (the hub's "Continue"): nothing new starts. */
  readonly resuming: boolean;
  /** Orders finished so far: before the first one there is no tap, so no ad. */
  readonly ordersCompleted: number;
  /** There is an order to start (the street is not finished). */
  readonly hasNext: boolean;
}

/**
 * Whether an interstitial is asked for before the room of a new order (TZ, решение 05.11.2026: when
 * the player has tapped to start the next order, on the result screen or in the hub). No counter or
 * timer of our own (S7): Bridge decides whether it actually shows. A resumed order and the very first
 * one (no tap: the first launch flies into the room) have none.
 */
export function shouldShowInterstitial(state: OrderStartState): boolean {
  return !state.resuming && state.hasNext && state.ordersCompleted > 0;
}
