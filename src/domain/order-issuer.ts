import type { Catalog } from './catalog';
import type { Client, GameContent, ManualOrder, RoomSlot, OrderTemplate } from './content';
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
    rooms,
    wishStyleId: manual.wishStyleId,
    basePayout: manual.basePayout,
    trialStyleId: trialFor(manual.wishStyleId, ctx.catalog),
    seed: manual.seed,
  };
}

function generateOrder(index: number, slots: readonly RoomSlot[], ctx: IssueContext): Order | null {
  const { content, catalog } = ctx;
  const rng = new Rng(deriveSeed(content.economy.generator.baseSeed, index));
  const options = content.templates
    .map((template) => ({ template, rooms: bindSlots(template.roomTypeIds, slots) }))
    .filter((o): o is { template: OrderTemplate; rooms: RoomSlot[] } => o.rooms !== null);
  if (options.length === 0) return null;
  const { template, rooms } = rng.weightedPick(options, (o) => o.template.weight);
  const client = pickClient(rng, [...content.clients.values()], catalog, content);
  return {
    id: orderId(`gen_${index}`),
    clientId: client.id,
    rooms,
    wishStyleId: client.favoriteStyleId,
    basePayout: rng.int(template.baseReward.min, template.baseReward.max),
    trialStyleId: trialFor(client.favoriteStyleId, catalog),
    seed: rng.nextSeed(),
  };
}

/** A style can be worked with when it is open or its one trial is still unspent. */
function isPlayable(style: StyleId, catalog: Catalog): boolean {
  return catalog.isStyleUnlocked(style) || catalog.isTrialAvailable(style);
}

/**
 * Only clients whose favorite style is playable are offered (no unwinnable orders). Those whose
 * style is still closed (they come with a trial) show up with probability `closedStyleChance`.
 */
function pickClient(rng: Rng, clients: Client[], catalog: Catalog, content: GameContent): Client {
  const playable = clients.filter((c) => isPlayable(c.favoriteStyleId, catalog));
  const closed = playable.filter((c) => !catalog.isStyleUnlocked(c.favoriteStyleId));
  const open = playable.filter((c) => catalog.isStyleUnlocked(c.favoriteStyleId));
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
