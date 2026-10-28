import type { Catalog } from '../domain/catalog';
import type { GameContent } from '../domain/content';
import type { Coins, RoomTypeId, StyleId, VariantId, ZoneId } from '../domain/ids';

/** What a style is to the player: theirs, free for one order (trial), or still to buy. */
export type CatalogStyleState = 'owned' | 'trial' | 'closed';

export interface CatalogStyleView {
  readonly styleId: StyleId;
  readonly state: CatalogStyleState;
  readonly price: Coins;
  /** Only a closed style can be bought; false for an owned one. */
  readonly canBuy: boolean;
  readonly affordable: boolean;
}

export interface CatalogVariantView {
  readonly variantId: VariantId;
  readonly zoneId: ZoneId;
  readonly price: Coins;
  readonly owned: boolean;
  readonly affordable: boolean;
}

/** The variants of one room type, in the order the room walks through its zones. */
export interface CatalogRoomView {
  readonly roomTypeId: RoomTypeId;
  readonly variants: readonly CatalogVariantView[];
}

/** Everything the catalog sheet draws (TZ, «Каталог»); the sheet keeps no game state. */
export interface CatalogView {
  readonly coins: Coins;
  readonly styles: readonly CatalogStyleView[];
  /** The style whose variants are listed: `focus`, otherwise the first one that is not owned. */
  readonly selected: CatalogStyleView;
  /** Standard variants of the selected style, per room type. Empty for an owned style. */
  readonly rooms: readonly CatalogRoomView[];
}

/** Premium looks are not sold, so they never appear here. */
export function describeCatalog(
  catalog: Catalog,
  content: GameContent,
  balance: Coins,
  focus?: StyleId,
): CatalogView {
  const styles = [...content.styles.keys()].map((styleId): CatalogStyleView => {
    const owned = catalog.isStyleUnlocked(styleId);
    const price = owned ? 0 : catalog.stylePrice(styleId);
    return {
      styleId,
      state: owned ? 'owned' : catalog.isTrialAvailable(styleId) ? 'trial' : 'closed',
      price,
      canBuy: !owned,
      affordable: !owned && balance >= price,
    };
  });
  const selected =
    styles.find((s) => s.styleId === focus) ?? styles.find((s) => s.canBuy) ?? styles[0];
  if (!selected) throw new Error('describeCatalog: the content has no styles');

  const rooms: CatalogRoomView[] = [];
  if (selected.canBuy) {
    for (const roomType of content.roomTypes.values()) {
      const variants: CatalogVariantView[] = [];
      for (const zone of roomType.zones) {
        for (const variant of content.variants.values()) {
          if (
            variant.tier !== 'standard' ||
            variant.styleId !== selected.styleId ||
            variant.roomTypeId !== roomType.id ||
            variant.zoneId !== zone.id
          ) {
            continue;
          }
          const price = catalog.variantPrice(variant);
          if (price === null) continue;
          variants.push({
            variantId: variant.id,
            zoneId: zone.id,
            price,
            owned: catalog.isOwned(variant),
            affordable: balance >= price,
          });
        }
      }
      if (variants.length > 0) rooms.push({ roomTypeId: roomType.id, variants });
    }
  }
  return { coins: balance, styles, selected, rooms };
}
