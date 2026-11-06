import type { GameContent, PremiumVariant } from './content';
import { DomainError } from './errors';
import type { SlotId, StyleId, VariantId, ZoneId } from './ids';
import type { Order } from './order';
import { deriveSeed, Rng } from './rng';

/** Every premium look of a zone in the client's main style: recipes (pa, pb) times palettes. */
export function premiumLooks(
  content: GameContent,
  roomTypeId: PremiumVariant['roomTypeId'],
  zone: ZoneId,
  style: PremiumVariant['styleId'],
): PremiumVariant[] {
  const looks: PremiumVariant[] = [];
  for (const v of content.variants.values()) {
    if (
      v.tier === 'premium' &&
      v.roomTypeId === roomTypeId &&
      v.zoneId === zone &&
      v.styleId === style
    ) {
      looks.push(v);
    }
  }
  return looks;
}

/** What a watched ad turned the premium card of a zone into: the looks to choose one of. */
export interface GiftOffer {
  readonly slotId: SlotId;
  readonly zoneId: ZoneId;
  readonly options: readonly VariantId[];
}

/**
 * The looks a gift offers in a zone (TZ, «Награда за ролик: подарок и выбор из трёх»): premium looks
 * of the client's main style, whether that style is open or not, `rules.options` of them (fewer when
 * the zone has fewer). Among them at least `rules.minRecipes` different recipes, so the choice is
 * between forms and not only colours. Looks among the `recent` ones are left out while enough others
 * remain. Pure in (order seed, room slot, zone, recent): the same ad shows the same three. The style
 * is the one the client wants in that room (Р7).
 */
export function offerGift(
  order: Pick<Order, 'seed'> & { readonly wishStyleId: StyleId },
  slot: SlotId,
  roomTypeId: PremiumVariant['roomTypeId'],
  zone: ZoneId,
  content: GameContent,
  recent: readonly VariantId[],
): PremiumVariant[] {
  const looks = premiumLooks(content, roomTypeId, zone, order.wishStyleId);
  if (looks.length === 0) {
    throw new DomainError('UNKNOWN_REF', `No premium look of ${order.wishStyleId} in ${zone}`);
  }
  const rules = content.economy.rewarded.gift;
  const rng = new Rng(deriveSeed(order.seed, `gift:${slot}:${zone}`));
  const remembered = new Set(recent.slice(-rules.recentMemory));
  // Looks not shown lately come first; the shuffle inside each group is the seed's.
  const ranked = [
    ...rng.shuffle(looks.filter((v) => !remembered.has(v.id))),
    ...rng.shuffle(looks.filter((v) => remembered.has(v.id))),
  ];
  const count = Math.min(rules.options, ranked.length);
  const chosen: PremiumVariant[] = [];
  const recipes = new Set<PremiumVariant['recipeId']>();
  const needed = Math.min(rules.minRecipes, count, new Set(ranked.map((v) => v.recipeId)).size);
  for (const look of ranked) {
    if (recipes.size >= needed) break;
    if (recipes.has(look.recipeId)) continue;
    recipes.add(look.recipeId);
    chosen.push(look);
  }
  for (const look of ranked) {
    if (chosen.length >= count) break;
    if (!chosen.includes(look)) chosen.push(look);
  }
  return rng.shuffle(chosen);
}
