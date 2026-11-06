import type { Appearance } from '../domain/appearance';
import type { GameContent, House, HouseShape } from '../domain/content';
import { clientOf } from '../domain/guest';
import type { Coins, HouseId, OrderId, StyleId, ThemeId } from '../domain/ids';
import { isStyleMixed, mainStyleOf, wishKeyOf, type Order } from '../domain/order';
import type { Street } from '../domain/street';
import type { RoomTabState } from './room-view';

export type HubWindowState = 'closed' | 'open' | 'done';

/** One window of the house as the hub draws it, one per room slot, in slot order. */
export interface HubWindowView {
  readonly state: HubWindowState;
  /** Palette of the curtains of a finished room, when one was recorded; null otherwise. */
  readonly look: string | null;
}

/** The order card at the bottom of the hub (TZ, «UI/UX → Хаб»). */
export interface HubCard {
  readonly orderId: OrderId;
  readonly clientNameKey: string;
  readonly portrait: Appearance;
  /** The style of the room to be played now (Р7: the rooms of a pair may want different styles). */
  readonly wishStyleId: StyleId;
  /** Room types the wish line names: all of them, or the room to be played when the styles differ. */
  readonly wishRoomTypeIds: readonly string[];
  /** Translation key of the client's wish line (`{style}`). */
  readonly wishKey: string;
  /** The wished style is closed and this order may use it once for free. */
  readonly trial: boolean;
  readonly roomTypeIds: readonly string[];
  /** Per room of the order, like `roomTypeIds`: ✓ closed, ● being played, ○ still to come. */
  readonly roomStates: readonly RoomTabState[];
  readonly reward: Coins;
  /** The order is already in progress: the button says "Continue", not "Start". */
  readonly resume: boolean;
}

/** Everything the hub screen draws, read from the domain; the scene keeps no game state of its own. */
export interface HubView {
  readonly coins: Coins;
  readonly houseId: HouseId;
  /** 1-based place of the shown house on the street, and the length of a finite street (null: no end). */
  readonly houseNumber: number;
  readonly houseCount: number | null;
  readonly shape: HouseShape;
  readonly facadePalette: string;
  /** The world theme the hub is drawn in (TZ, «Тема мира»). */
  readonly theme: ThemeId;
  readonly windows: readonly HubWindowView[];
  /** Rooms of the shown house that are done, of all its rooms: the progress of the house in the bar. */
  readonly roomsDone: number;
  readonly roomsTotal: number;
  /** Window that carries the badge of the order: the room being played, the first still to do. */
  readonly markSlot: number | null;
  /** Windows of the rooms still to come after `markSlot`: they carry the dimmed badge "2". */
  readonly queuedSlots: readonly number[];
  /** A room of the shown house is done: flowers at the porch. */
  readonly flowers: boolean;
  /** Null when the street is finished and no order is left. */
  readonly card: HubCard | null;
  readonly streetDone: boolean;
}

export interface HubState {
  readonly balance: Coins;
  readonly street: Street;
  /** The order the hub offers: the one in progress, otherwise the next one; null at the end of the street. */
  readonly order: Order | null;
  readonly resume: boolean;
  readonly content: GameContent;
  /**
   * Rooms of the order in progress that were already closed with "Done", with the palette of the
   * curtains each was closed with: their windows show it before the order is over.
   */
  readonly closed?: Readonly<Record<string, string | null>>;
  /** The world theme the hub is shown in. */
  readonly theme: ThemeId;
}

/**
 * The hub for one house: the current one by default, or `focus` (the house the player has just
 * finished, which the street has already left behind). At the end of the street the last house
 * stays on show.
 */
export function describeHub(state: HubState, focus?: HouseId): HubView {
  const { street, content, order } = state;
  // At the end of a finite street its last house stays on show.
  const house: House | null =
    (focus && street.house(focus)) || street.currentHouse() || lastHouse(street);
  if (!house) throw new Error('describeHub: the content has no houses');

  const windows = house.slots.map((slot): HubWindowView => {
    if (street.isSlotDone(slot.id)) return { state: 'done', look: street.lookOf(slot.id) };
    const closed = state.closed?.[slot.id];
    if (closed !== undefined) return { state: 'done', look: closed };
    const ordered = order?.rooms.some((r) => r.id === slot.id) ?? false;
    return { state: ordered ? 'open' : 'closed', look: null };
  });
  const waiting = windows.flatMap((w, index) => (w.state === 'open' ? [index] : []));
  const [mark = null, ...queued] = waiting;

  let card: HubCard | null = null;
  if (order) {
    const client = clientOf(order, content);
    // The room to be played: the first one not closed yet.
    const current = order.rooms.find((r) => state.closed?.[r.id] === undefined);
    const mixed = isStyleMixed(order);
    card = {
      orderId: order.id,
      clientNameKey: client.nameKey,
      portrait: client.portrait,
      wishStyleId: current?.wishStyleId ?? mainStyleOf(order),
      wishRoomTypeIds:
        mixed && current ? [current.roomTypeId] : order.rooms.map((r) => r.roomTypeId),
      wishKey: wishKeyOf(order, content),
      // The badge goes with the style the card names: a pair in two styles has its trial in one room.
      trial:
        order.trialStyleId !== null &&
        (current?.wishStyleId ?? mainStyleOf(order)) === order.trialStyleId,
      roomTypeIds: order.rooms.map((r) => r.roomTypeId),
      roomStates: order.rooms.map((r): RoomTabState => {
        if (state.closed?.[r.id] !== undefined || street.isSlotDone(r.id)) return 'done';
        return r.id === order.rooms.find((o) => state.closed?.[o.id] === undefined)?.id
          ? 'active'
          : 'next';
      }),
      reward: order.basePayout,
      resume: state.resume,
    };
  }

  return {
    coins: state.balance,
    houseId: house.id,
    houseNumber: street.indexOf(house.id) + 1,
    houseCount: content.houseGenerator ? null : content.houses.length,
    shape: house.shape,
    facadePalette: house.facadePalette,
    theme: state.theme,
    windows,
    roomsDone: windows.filter((w) => w.state === 'done').length,
    roomsTotal: windows.length,
    markSlot: mark,
    queuedSlots: queued,
    flowers: windows.some((w) => w.state === 'done'),
    card,
    streetDone: street.currentHouse() === null,
  };
}

function lastHouse(street: Street): House | null {
  let last: House | null = null;
  for (let i = 0; street.houseAt(i) !== null; i++) last = street.houseAt(i);
  return last;
}
