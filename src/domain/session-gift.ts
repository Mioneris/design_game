import type { Catalog } from './catalog';
import type { Economy, GameContent, StandardVariant } from './content';
import type { Coins, RoomTypeId, Seed, VariantId } from './ids';
import { Rng } from './rng';
import type { Wallet } from './wallet';

/** What the parcel of a run holds (Р7, «Подарок за 3 заказа»). */
export type SessionGift =
  | { readonly kind: 'coins'; readonly amount: Coins }
  | { readonly kind: 'variant'; readonly variantId: VariantId };

/** The `finished`-th order of the run brings a parcel: every `rules.every`-th one does. */
export function isGiftOrder(finished: number, rules: Economy['sessionGift']): boolean {
  return rules.every > 0 && finished > 0 && finished % rules.every === 0;
}

/**
 * Standard variants the player does not have yet, the rooms of the order just finished first (their
 * art is on hand to be shown); others when those rooms have none left.
 */
function closedVariants(
  catalog: Catalog,
  content: GameContent,
  rooms: readonly RoomTypeId[],
): StandardVariant[] {
  const closed = [...content.variants.values()].filter(
    (v): v is StandardVariant => v.tier === 'standard' && !catalog.isOwned(v),
  );
  const near = closed.filter((v) => rooms.includes(v.roomTypeId));
  return near.length > 0 ? near : closed;
}

/**
 * Rolls the parcel (T5: the seed decides): a closed variant with weight `variantWeight` when there is
 * one, otherwise coins, an amount picked by its weight. Pure: nothing is given here (`grantGift`).
 */
export function rollSessionGift(
  seed: Seed,
  catalog: Catalog,
  content: GameContent,
  rooms: readonly RoomTypeId[],
): SessionGift {
  const rules = content.economy.sessionGift;
  const rng = new Rng(seed);
  const coinsWeight = rules.coins.reduce((sum, c) => sum + c.weight, 0);
  const wantsVariant = rng.next() * (coinsWeight + rules.variantWeight) < rules.variantWeight;
  const coins = rng.weightedPick(rules.coins, (c) => c.weight);
  const variantRoll = rng.next();
  const variants = closedVariants(catalog, content, rooms);
  if (wantsVariant && variants.length > 0) {
    const variant = variants[Math.floor(variantRoll * variants.length)] as StandardVariant;
    return { kind: 'variant', variantId: variant.id };
  }
  return { kind: 'coins', amount: coins.amount };
}

/** Hands the parcel over: the coins go to the wallet, the variant to the catalog. */
export function grantGift(
  gift: SessionGift,
  wallet: Wallet,
  catalog: Catalog,
  content: GameContent,
): void {
  if (gift.kind === 'coins') {
    wallet.credit(gift.amount);
    return;
  }
  const variant = content.variants.get(gift.variantId);
  if (variant) catalog.grantVariant(variant);
}
