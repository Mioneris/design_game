import type { RoomSlot } from './content';
import type { ClientId, Coins, OrderId, Seed, StyleId } from './ids';

/** An order ready to play: slots are bound to the open house, the trial is already decided. */
export interface Order {
  readonly id: OrderId;
  readonly clientId: ClientId;
  readonly rooms: readonly RoomSlot[];
  readonly wishStyleId: StyleId;
  readonly basePayout: Coins;
  /** Set when the wished style is closed and its one trial is still unspent. */
  readonly trialStyleId: StyleId | null;
  /** Source of the dirt layout of every room in this order. */
  readonly seed: Seed;
}
