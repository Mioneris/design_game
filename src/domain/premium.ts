import type { GameContent, PremiumVariant } from './content';
import { DomainError } from './errors';
import type { SlotId, ZoneId } from './ids';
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

/**
 * The look a rewarded ad unlocks in a zone (TZ, «Премиум в стиле клиента»): a premium recipe of the
 * client's main style, whether that style is open or not, in one of the four premium palettes.
 * Pure in (order seed, room slot, zone), so the ad of an order always opens the same look and the
 * card it unlocks does not change on a reload. Draws: the recipe, then the palette.
 */
export function pickPremium(
  order: Pick<Order, 'seed' | 'wishStyleId'>,
  slot: SlotId,
  roomTypeId: PremiumVariant['roomTypeId'],
  zone: ZoneId,
  content: GameContent,
): PremiumVariant {
  const looks = premiumLooks(content, roomTypeId, zone, order.wishStyleId);
  if (looks.length === 0) {
    throw new DomainError('UNKNOWN_REF', `No premium look of ${order.wishStyleId} in ${zone}`);
  }
  const rng = new Rng(deriveSeed(order.seed, `premium:${slot}:${zone}`));
  const recipe = rng.pick([...new Set(looks.map((v) => v.recipeId))]);
  const palette = rng.pick([...new Set(looks.map((v) => v.palette))]);
  const pick = looks.find((v) => v.recipeId === recipe && v.palette === palette);
  if (!pick) throw new DomainError('UNKNOWN_REF', `Premium look ${recipe} in ${palette}`);
  return pick;
}
