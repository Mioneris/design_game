/**
 * Whether an interstitial follows the order that has just been finished (TZ, «Реклама»: after the
 * result, between orders). `ordersCompleted` counts that order already; every N-th one shows an
 * ad, so with 2 the first order is ad-free (R3: 1, Bridge decides whether it shows). 0 turns them off.
 */
export function shouldShowInterstitial(ordersCompleted: number, everyOrders: number): boolean {
  if (!Number.isInteger(everyOrders) || everyOrders <= 0) return false;
  return ordersCompleted > 0 && ordersCompleted % everyOrders === 0;
}
