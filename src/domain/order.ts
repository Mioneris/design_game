import type { GameContent, RoomSlot } from './content';
import { DomainError } from './errors';
import type { ClientId, Coins, OrderId, Seed, SlotId, StyleId, ZoneId } from './ids';

/** The wish line of generated orders (`{style}`); manual orders may bring their own. */
export const DEFAULT_WISH_KEY = 'order.wish';

/** Translation key of what the client says about the wished style. */
export function wishKeyOf(order: Pick<Order, 'id'>, content: GameContent): string {
  return content.manualOrders.find((m) => m.id === order.id)?.wishKey ?? DEFAULT_WISH_KEY;
}

/**
 * A room of an order: a slot of the open house and the style the client wants in it (Р7: the rooms
 * of a pair may want different styles; the scoring, the premium looks and the face follow the room).
 */
export interface OrderRoom extends RoomSlot {
  readonly wishStyleId: StyleId;
}

/** An order ready to play: slots are bound to the open house, the trial is already decided. */
export interface Order {
  readonly id: OrderId;
  readonly clientId: ClientId;
  /** Set for a generated client: the seed the guest is made from (`clientOf`); null for a named one. */
  readonly guestSeed: Seed | null;
  readonly rooms: readonly OrderRoom[];
  readonly basePayout: Coins;
  /** Set when a wished style is closed and its one trial is still unspent (one room at most, Р7). */
  readonly trialStyleId: StyleId | null;
  /** Source of the dirt layout of every room in this order. */
  readonly seed: Seed;
}

/** The style of the order as a whole: its first room's (the "in a row" rule and the guest's look). */
export function mainStyleOf(order: Pick<Order, 'rooms'>): StyleId {
  const first = order.rooms[0];
  if (!first) throw new DomainError('UNKNOWN_REF', 'An order without rooms');
  return first.wishStyleId;
}

/** The style the client wants in one room of the order. */
export function wishStyleOf(order: Pick<Order, 'rooms'>, slot: SlotId): StyleId {
  const room = order.rooms.find((r) => r.id === slot);
  if (!room) throw new DomainError('UNKNOWN_REF', `Slot ${slot} is not in this order`);
  return room.wishStyleId;
}

/** The rooms of the order want more than one style. */
export function isStyleMixed(order: Pick<Order, 'rooms'>): boolean {
  return new Set(order.rooms.map((r) => r.wishStyleId)).size > 1;
}

/** Zones of a manual order that stand furnished from the start and are not scored (Р7). */
export function presetZonesOf(order: Pick<Order, 'id'>, content: GameContent): readonly ZoneId[] {
  return content.manualOrders.find((m) => m.id === order.id)?.presetZones ?? [];
}
