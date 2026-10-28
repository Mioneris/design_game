import type { Catalog } from './catalog';
import type { GameContent, ManualOrder, OrderTemplate, Range, RoomSlot } from './content';
import { guestId } from './guest';
import { orderId, type RoomTypeId, type StyleId } from './ids';
import type { Order } from './order';
import { deriveSeed, Rng } from './rng';
import type { Street } from './street';

export interface IssueContext {
  readonly content: GameContent;
  readonly catalog: Catalog;
  readonly street: Street;
}

/**
 * The order with the given index. The first ones come from orders.manual.json; later ones are
 * generated from templates, seeded by (baseSeed, index) so the same index always yields the
 * same order for the same progress (T5). Null when the street has no room left to work on.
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

function fromManual(manual: ManualOrder, rooms: RoomSlot[], ctx: IssueContext): Order {
  return {
    id: manual.id,
    clientId: manual.clientId,
    guestSeed: null,
    rooms,
    wishStyleId: manual.wishStyleId,
    basePayout: manual.basePayout,
    trialStyleId: trialFor(manual.wishStyleId, ctx.catalog),
    seed: manual.seed,
  };
}

function generateOrder(index: number, slots: readonly RoomSlot[], ctx: IssueContext): Order | null {
  const { content, catalog } = ctx;
  const { generator } = content.economy;
  const rng = new Rng(deriveSeed(generator.baseSeed, index));
  // The draws below are spent in every case, so the style, the client and the payout do not depend
  // on whether the order took one room or two, nor on a named client or a guest being chosen.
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
  const rooms = pair ?? single.rooms;
  const style = pickStyle(rng, [...content.styles.keys()], catalog, content);
  const named = [...content.clients.values()].filter((c) => c.favoriteStyleId === style);
  const takesNamed = rng.chance(generator.namedClientChance);
  const namedPick = named.length > 0 ? rng.pick(named) : null;
  const guestSeed = rng.nextSeed();
  const client = takesNamed ? namedPick : null;
  const rangeOf = (room: RoomSlot | undefined): Range =>
    (room && content.templates.find((t) => t.roomTypeIds[0] === room.roomTypeId)?.baseReward) ||
    single.template.baseReward;
  const baseA = rng.int(rangeOf(rooms[0]).min, rangeOf(rooms[0]).max);
  const baseB = rng.int(rangeOf(rooms[1]).min, rangeOf(rooms[1]).max);
  return {
    id: orderId(`gen_${index}`),
    clientId: client ? client.id : guestId(index),
    guestSeed: client ? null : guestSeed,
    rooms,
    wishStyleId: style,
    basePayout: pair ? Math.round((baseA + baseB) * generator.twoRoomBonus) : baseA,
    trialStyleId: trialFor(style, catalog),
    seed: rng.nextSeed(),
  };
}

/** A style can be worked with when it is open or its one trial is still unspent. */
function isPlayable(style: StyleId, catalog: Catalog): boolean {
  return catalog.isStyleUnlocked(style) || catalog.isTrialAvailable(style);
}

/**
 * Only playable styles are offered (no unwinnable orders). A style that is still closed (it comes
 * with a trial) is chosen with probability `closedStyleChance`.
 */
function pickStyle(rng: Rng, styles: StyleId[], catalog: Catalog, content: GameContent): StyleId {
  const playable = styles.filter((s) => isPlayable(s, catalog));
  const closed = playable.filter((s) => !catalog.isStyleUnlocked(s));
  const open = playable.filter((s) => catalog.isStyleUnlocked(s));
  const preferred = rng.chance(content.economy.generator.closedStyleChance) ? closed : open;
  return rng.pick(preferred.length > 0 ? preferred : playable);
}

function trialFor(styleId: Order['wishStyleId'], catalog: Catalog): Order['trialStyleId'] {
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
