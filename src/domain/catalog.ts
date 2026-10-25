import type { GameContent, Variant } from './content';
import { DomainError } from './errors';
import { EventSource } from './events';
import type { StyleId, VariantId } from './ids';

export interface CatalogSnapshot {
  readonly unlockedStyles: readonly StyleId[];
  readonly unlockedVariants: readonly VariantId[];
  readonly usedTrials: readonly StyleId[];
}

/** What the order needs from the catalog to decide whether a variant may be picked. */
export interface VariantAccess {
  isOwned(variant: Variant): boolean;
}

/** Unlocked styles and variants plus the trials already spent (one trial per style, ever). */
export class Catalog extends EventSource implements VariantAccess {
  private constructor(
    private readonly content: GameContent,
    private readonly unlockedStyles: Set<StyleId>,
    private readonly unlockedVariants: Set<VariantId>,
    private readonly usedTrials: Set<StyleId>,
  ) {
    super();
  }

  static initial(content: GameContent): Catalog {
    const open = [...content.styles.values()].filter((s) => s.defaultUnlocked).map((s) => s.id);
    return new Catalog(content, new Set(open), new Set(), new Set());
  }

  /** Ids the content no longer knows are dropped: content may shrink between releases. */
  static restore(content: GameContent, snapshot: CatalogSnapshot): Catalog {
    return new Catalog(
      content,
      new Set(snapshot.unlockedStyles.filter((id) => content.styles.has(id))),
      new Set(snapshot.unlockedVariants.filter((id) => content.variants.has(id))),
      new Set(snapshot.usedTrials.filter((id) => content.styles.has(id))),
    );
  }

  isStyleUnlocked(id: StyleId): boolean {
    return this.unlockedStyles.has(id);
  }

  isOwned(variant: Variant): boolean {
    if (variant.tier === 'premium') return false;
    return this.unlockedStyles.has(variant.styleId) || this.unlockedVariants.has(variant.id);
  }

  /** A closed style whose trial has not been spent yet can be tried for free in one order. */
  isTrialAvailable(id: StyleId): boolean {
    return !this.unlockedStyles.has(id) && !this.usedTrials.has(id);
  }

  stylePrice(id: StyleId): number {
    const price = this.content.economy.catalog.stylePrices[id];
    if (price === undefined) throw new DomainError('NOT_FOR_SALE', `Style ${id} has no price`);
    return price;
  }

  /** Premium variants are not sold; null means "not for sale". */
  variantPrice(variant: Variant): number | null {
    return variant.tier === 'premium' ? null : this.content.economy.catalog.variantPrice;
  }

  /** Unlocks after payment; the wallet is charged by `purchaseStyle`. */
  unlockStyle(id: StyleId, price: number): void {
    if (this.unlockedStyles.has(id)) throw new DomainError('ALREADY_UNLOCKED', `Style ${id}`);
    this.unlockedStyles.add(id);
    this.record({ type: 'StylePurchased', styleId: id, price });
  }

  unlockVariant(variant: Variant, price: number): void {
    if (this.isOwned(variant)) throw new DomainError('ALREADY_UNLOCKED', `Variant ${variant.id}`);
    this.unlockedVariants.add(variant.id);
    this.record({ type: 'VariantPurchased', variantId: variant.id, price });
  }

  /** Spends the trial after an order and invites the player to buy the style. */
  consumeTrial(id: StyleId): void {
    if (!this.isTrialAvailable(id)) return;
    this.usedTrials.add(id);
    this.record({ type: 'TrialConsumed', styleId: id });
    this.record({ type: 'StylePurchaseOffered', styleId: id, price: this.stylePrice(id) });
  }

  toSnapshot(): CatalogSnapshot {
    return {
      unlockedStyles: [...this.unlockedStyles],
      unlockedVariants: [...this.unlockedVariants],
      usedTrials: [...this.usedTrials],
    };
  }
}
