import type { Catalog } from './catalog';
import type { Economy, GameContent, ManualOrder, OrderTemplate, Range, RoomSlot } from './content';
import { guestId } from './guest';
import { orderId, type RoomTypeId, type StyleId } from './ids';
import { mainStyleOf, type Order, type OrderRoom } from './order';
import { deriveSeed, Rng } from './rng';
import type { Street } from './street';

/**
 * A style the player has just bought (Р7): the next generated order is in it for sure
 * (`guaranteed`), then `left` more orders choose it with the weight of `economy.styleBoost`.
 */
export interface StyleBoost {
  readonly styleId: StyleId;
  readonly guaranteed: boolean;
  readonly left: number;
}

/** What the generator remembers of the orders before: their main styles and the boost of a purchase. */
export interface StyleMemory {
  /** Main styles of the latest orders, oldest first (the rule of `generator.maxSameStyleInRow`). */
  readonly history: readonly StyleId[];
  readonly boost: StyleBoost | null;
}

export const EMPTY_STYLE_MEMORY: StyleMemory = { history: [], boost: null };

/** The history keeps this many styles: more than any sensible "in a row" limit. */
const HISTORY_KEPT = 8;

export interface IssueContext {
  readonly content: GameContent;
  readonly catalog: Catalog;
  readonly street: Street;
  /** Omitted: no history and no boost (a fresh game). */
  readonly styles?: StyleMemory;
}

/**
 * The order with the given index. The first ones come from orders.manual.json; later ones are
 * generated from templates, seeded by (baseSeed, index) and by what the generator remembers
 * (`styles`), so the same index always yields the same order for the same progress (T5). Null when
 * the street has no room left to work on.
 */
export function issueOrder(index: number, ctx: IssueContext): Order | null {
  const slots = ctx.street.openSlots();
  if (slots.length === 0) return null;
  const manual = ctx.content.manualOrders[index];
  if (manual) {
    const rooms = bindSlots(manual.roomTypeIds, slots);
    // A manual order that no longer fits the open house, or asks for a closed style whose trial
    // is spent (nothing could be picked), yields to the generator.
    if (rooms && isPlayable(manual.wishStyleId, ctx.catalog)) return fromManual(manual, rooms, ctx);
  }
  return generateOrder(index, slots, ctx);
}

/** Orders made by the generator (not written by hand): their id says so. */
export const isGenerated = (order: Pick<Order, 'id'>): boolean => order.id.startsWith('gen_');

/**
 * The memory after an order has started: its main style joins the history, and a generated order
 * spends the boost of a purchase (the guaranteed one first, then the weighted ones).
 */
export function rememberOrder(memory: StyleMemory, order: Order): StyleMemory {
  const history = [...memory.history, mainStyleOf(order)].slice(-HISTORY_KEPT);
  let boost = memory.boost;
  if (boost && isGenerated(order)) {
    if (boost.guaranteed) boost = boost.left > 0 ? { ...boost, guaranteed: false } : null;
    else boost = boost.left > 1 ? { ...boost, left: boost.left - 1 } : null;
  }
  return { history, boost };
}

/** The memory after a style was bought: the next generated orders lean to it (`economy.styleBoost`). */
export function boostAfterPurchase(
  memory: StyleMemory,
  styleId: StyleId,
  rules: Economy['styleBoost'],
): StyleMemory {
  return { ...memory, boost: { styleId, guaranteed: true, left: rules.orders } };
}

function fromManual(manual: ManualOrder, slots: RoomSlot[], ctx: IssueContext): Order {
  return {
    id: manual.id,
    clientId: manual.clientId,
    guestSeed: null,
    rooms: slots.map((slot) => ({ ...slot, wishStyleId: manual.wishStyleId })),
    basePayout: manual.basePayout,
    trialStyleId: trialFor(manual.wishStyleId, ctx.catalog),
    seed: manual.seed,
  };
}

function generateOrder(index: number, slots: readonly RoomSlot[], ctx: IssueContext): Order | null {
  const { content, catalog } = ctx;
  const { generator } = content.economy;
  const rng = new Rng(deriveSeed(generator.baseSeed, index));
  // The draws below are spent in every case, so the client and the payout do not depend on whether
  // the order took one room or two, nor on a named client or a guest being chosen.
  const wantsPair = rng.chance(generator.twoRoomChance);
  const pairRoll = rng.next();
  const options = content.templates
    .filter((template) => template.roomTypeIds.length === 1)
    .map((template) => ({ template, rooms: bindSlots(template.roomTypeIds, slots) }))
    .filter((o): o is { template: OrderTemplate; rooms: RoomSlot[] } => o.rooms !== null);
  if (options.length === 0) return null;
  const single = rng.weightedPick(options, (o) => o.template.weight);
  // Pairs come from the rooms of the open house that are not done, in the house's order.
  const pairs = slots.flatMap((a, i) => slots.slice(i + 1).map((b): RoomSlot[] => [a, b]));
  const pair =
    wantsPair && pairs.length > 0 ? (pairs[Math.floor(pairRoll * pairs.length)] ?? null) : null;
  const slotsOfOrder = pair ?? single.rooms;
  // The styles have a stream of their own: the rules of Р7 spend a varying number of draws.
  const styles = chooseStyles(
    new Rng(deriveSeed(generator.baseSeed, `style:${index}`)),
    slotsOfOrder.length,
    ctx,
  );
  const style = styles[0] as StyleId;
  const named = [...content.clients.values()].filter((c) => c.favoriteStyleId === style);
  const takesNamed = rng.chance(generator.namedClientChance);
  const namedPick = named.length > 0 ? rng.pick(named) : null;
  const guestSeed = rng.nextSeed();
  const client = takesNamed ? namedPick : null;
  const rangeOf = (room: RoomSlot | undefined): Range =>
    (room && content.templates.find((t) => t.roomTypeIds[0] === room.roomTypeId)?.baseReward) ||
    single.template.baseReward;
  const baseA = rng.int(rangeOf(slotsOfOrder[0]).min, rangeOf(slotsOfOrder[0]).max);
  const baseB = rng.int(rangeOf(slotsOfOrder[1]).min, rangeOf(slotsOfOrder[1]).max);
  const rooms: OrderRoom[] = slotsOfOrder.map((slot, i) => ({
    ...slot,
    wishStyleId: styles[i] ?? style,
  }));
  return {
    id: orderId(`gen_${index}`),
    clientId: client ? client.id : guestId(index),
    guestSeed: client ? null : guestSeed,
    rooms,
    basePayout: pair ? Math.round((baseA + baseB) * generator.twoRoomBonus) : baseA,
    trialStyleId: styles.map((s) => trialFor(s, catalog)).find((s) => s !== null) ?? null,
    seed: rng.nextSeed(),
  };
}

/**
 * The wished style of each room (Р7). The main style: the bought style for sure right after the
 * purchase, then with the boost's weight; otherwise a closed style with `closedStyleChance` and an
 * open one the rest of the time. No style comes more than `maxSameStyleInRow` orders in a row while
 * another is playable (an open one first). With two or more styles open, the second room of a pair
 * wants another style with `mixedRoomsChance`; of two different styles only one may be a trial.
 * Only playable styles are offered (no unwinnable orders).
 */
function chooseStyles(rng: Rng, rooms: number, ctx: IssueContext): StyleId[] {
  const { content, catalog } = ctx;
  const { generator, styleBoost } = content.economy;
  const memory = ctx.styles ?? EMPTY_STYLE_MEMORY;
  const playable = [...content.styles.keys()].filter((s) => isPlayable(s, catalog));
  const open = playable.filter((s) => catalog.isStyleUnlocked(s));
  const closed = playable.filter((s) => !catalog.isStyleUnlocked(s));
  const boost = memory.boost && catalog.isStyleUnlocked(memory.boost.styleId) ? memory.boost : null;
  // Every draw is spent whatever the branch: one memory, one seed, one sequence.
  const boostRoll = rng.chance(styleBoost.weight);
  const closedRoll = rng.chance(generator.closedStyleChance);
  const pickRoll = rng.next();
  const rowRoll = rng.next();
  const mixRoll = rng.chance(generator.mixedRoomsChance);
  const secondRoll = rng.next();
  const at = <T>(list: readonly T[], roll: number): T => list[Math.floor(roll * list.length)] as T;

  let main: StyleId;
  if (boost?.guaranteed) main = boost.styleId;
  else if (boost && boost.left > 0 && boostRoll) main = boost.styleId;
  else {
    const preferred = closedRoll ? closed : open;
    main = at(preferred.length > 0 ? preferred : playable, pickRoll);
  }
  if (!boost?.guaranteed) {
    const limit = generator.maxSameStyleInRow;
    const recent = memory.history.slice(-limit);
    if (limit > 0 && recent.length === limit && recent.every((s) => s === main)) {
      const others = open.filter((s) => s !== main);
      const alternatives = others.length > 0 ? others : closed.filter((s) => s !== main);
      if (alternatives.length > 0) main = at(alternatives, rowRoll);
    }
  }
  const styles = [main];
  for (let i = 1; i < rooms; i++) {
    let style = main;
    if (open.length >= 2 && mixRoll) {
      const mainIsTrial = !catalog.isStyleUnlocked(main);
      const others = playable.filter(
        (s) => s !== main && !(mainIsTrial && !catalog.isStyleUnlocked(s)),
      );
      if (others.length > 0) style = at(others, secondRoll);
    }
    styles.push(style);
  }
  return styles;
}

/** A style can be worked with when it is open or its one trial is still unspent. */
function isPlayable(style: StyleId, catalog: Catalog): boolean {
  return catalog.isStyleUnlocked(style) || catalog.isTrialAvailable(style);
}

function trialFor(styleId: StyleId, catalog: Catalog): Order['trialStyleId'] {
  return catalog.isTrialAvailable(styleId) ? styleId : null;
}

/** Assigns a distinct open slot to each requested room type; null if some type has no slot. */
function bindSlots(types: readonly RoomTypeId[], slots: readonly RoomSlot[]): RoomSlot[] | null {
  const free = [...slots];
  const bound: RoomSlot[] = [];
  for (const type of types) {
    const index = free.findIndex((s) => s.roomTypeId === type);
    if (index < 0) return null;
    bound.push(free.splice(index, 1)[0] as RoomSlot);
  }
  return bound;
}
