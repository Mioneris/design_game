import type { Catalog } from './catalog';
import type { OrderResult, OrderSession } from './order-session';
import type { Street } from './street';
import type { Wallet } from './wallet';

/**
 * Closes an order across aggregates: scores it (`streak`: which order in a row of the run, Р7),
 * pays the client, spends the trial (and offers the style for sale) and ticks the street, with
 * what each room shows from outside. Each aggregate records its own events; the caller drains them
 * in the order session -> wallet -> catalog -> street.
 */
export function settleOrder(
  session: OrderSession,
  wallet: Wallet,
  catalog: Catalog,
  street: Street,
  streak = 1,
): OrderResult {
  const result = session.finish(streak);
  wallet.credit(result.payout);
  if (session.order.trialStyleId) catalog.consumeTrial(session.order.trialStyleId);
  street.completeSlots(
    session.order.rooms.map((r) => r.id),
    session.windowLooks(),
  );
  return result;
}
