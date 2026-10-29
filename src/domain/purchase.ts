import type { Catalog } from './catalog';
import type { GameContent } from './content';
import { DomainError } from './errors';
import type { StyleId, ThemeId, VariantId } from './ids';
import type { Wallet } from './wallet';

/** Checks first, mutates second: a failed purchase leaves wallet and catalog untouched. */
export function purchaseStyle(catalog: Catalog, wallet: Wallet, id: StyleId): void {
  if (catalog.isStyleUnlocked(id)) throw new DomainError('ALREADY_UNLOCKED', `Style ${id}`);
  const price = catalog.stylePrice(id);
  wallet.debit(price);
  catalog.unlockStyle(id, price);
}

export function purchaseVariant(
  catalog: Catalog,
  wallet: Wallet,
  content: GameContent,
  id: VariantId,
): void {
  const variant = content.variants.get(id);
  if (!variant) throw new DomainError('UNKNOWN_REF', `Variant ${id}`);
  const price = catalog.variantPrice(variant);
  if (price === null) throw new DomainError('NOT_FOR_SALE', `Variant ${id} is premium`);
  if (catalog.isOwned(variant)) throw new DomainError('ALREADY_UNLOCKED', `Variant ${id}`);
  wallet.debit(price);
  catalog.unlockVariant(variant, price);
}

/** A theme is bought and put on at once; the hub shows it in the gift's ceremony (Ф11d). */
export function purchaseTheme(catalog: Catalog, wallet: Wallet, id: ThemeId): void {
  if (catalog.isThemeUnlocked(id)) throw new DomainError('ALREADY_UNLOCKED', `Theme ${id}`);
  const price = catalog.themePrice(id);
  wallet.debit(price);
  catalog.unlockTheme(id, price);
}
