import type { GameContent, RoomSlot } from './content';
import type { ClientId, Coins, OrderId, Seed, StyleId } from './ids';

/** The wish line of generated orders (`{style}`); manual orders may bring their own. */
export const DEFAULT_WISH_KEY = 'order.wish';

/** Translation key of what the client says about the wished style. */
export function wishKeyOf(order: Pick<Order, 'id'>, content: GameContent): string {
  return content.manualOrders.find((m) => m.id === order.id)?.wishKey ?? DEFAULT_WISH_KEY;
}

/** An order ready to play: slots are bound to the open house, the trial is already decided. */
export interface Order {
  readonly id: OrderId;
  readonly clientId: ClientId;
  /** Set for a generated client: the seed the guest is made from (`clientOf`); null for a named one. */
  readonly guestSeed: Seed | null;
  readonly rooms: readonly RoomSlot[];
  readonly wishStyleId: StyleId;
  readonly basePayout: Coins;
  /** Set when the wished style is closed and its one trial is still unspent. */
  readonly trialStyleId: StyleId | null;
  /** Source of the dirt layout of every room in this order. */
  readonly seed: Seed;
}
