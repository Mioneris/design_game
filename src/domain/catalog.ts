import type { GameContent, Variant } from './content';
import { DomainError } from './errors';
import { EventSource } from './events';
import type { StyleId, ThemeId, VariantId } from './ids';

/** The theme everyone has: the day palettes (TZ, «Тема мира»). */
export const FREE_THEME: ThemeId = 'day';

export interface CatalogSnapshot {
  readonly unlockedStyles: readonly StyleId[];
  readonly unlockedVariants: readonly VariantId[];
  readonly usedTrials: readonly StyleId[];
  /** Bought world themes (not the free day) and the one the hub is shown in. */
  readonly unlockedThemes: readonly ThemeId[];
  readonly theme: ThemeId;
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
    private readonly unlockedThemes: Set<ThemeId>,
    private selected: ThemeId,
  ) {
    super();
  }

  static initial(content: GameContent): Catalog {
    const open = [...content.styles.values()].filter((s) => s.defaultUnlocked).map((s) => s.id);
    return new Catalog(content, new Set(open), new Set(), new Set(), new Set(), FREE_THEME);
  }

  /** Ids the content no longer knows are dropped: content may shrink between releases. */
  static restore(content: GameContent, snapshot: CatalogSnapshot): Catalog {
    const themes = new Set(
      snapshot.unlockedThemes.filter((id) => content.economy.themes.prices[id] !== undefined),
    );
    return new Catalog(
      content,
      new Set(snapshot.unlockedStyles.filter((id) => content.styles.has(id))),
      new Set(snapshot.unlockedVariants.filter((id) => content.variants.has(id))),
      new Set(snapshot.usedTrials.filter((id) => content.styles.has(id))),
      themes,
      themes.has(snapshot.theme) ? snapshot.theme : FREE_THEME,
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

  /** A variant given away (the parcel of a run, Р7): owned from now on, nothing is paid. */
  grantVariant(variant: Variant): void {
    if (variant.tier === 'premium' || this.isOwned(variant)) {
      throw new DomainError('ALREADY_UNLOCKED', `Variant ${variant.id}`);
    }
    this.unlockedVariants.add(variant.id);
    this.record({ type: 'VariantGranted', variantId: variant.id });
  }

  /** The theme the hub is shown in. */
  get theme(): ThemeId {
    return this.selected;
  }

  isThemeUnlocked(id: ThemeId): boolean {
    return id === FREE_THEME || this.unlockedThemes.has(id);
  }

  themePrice(id: ThemeId): number {
    const price = this.content.economy.themes.prices[id];
    if (price === undefined) throw new DomainError('NOT_FOR_SALE', `Theme ${id} has no price`);
    return price;
  }

  /** Unlocks after payment and puts the theme on; the wallet is charged by `purchaseTheme`. */
  unlockTheme(id: ThemeId, price: number): void {
    if (this.isThemeUnlocked(id)) throw new DomainError('ALREADY_UNLOCKED', `Theme ${id}`);
    this.unlockedThemes.add(id);
    this.record({ type: 'ThemePurchased', themeId: id, price });
    this.selectTheme(id);
  }

  /** Switching between the themes the player has is free. */
  selectTheme(id: ThemeId): void {
    if (!this.isThemeUnlocked(id))
      throw new DomainError('THEME_LOCKED', `Theme ${id} is not bought`);
    if (this.selected === id) return;
    this.selected = id;
    this.record({ type: 'ThemeSelected', themeId: id });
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
      unlockedThemes: [...this.unlockedThemes],
      theme: this.selected,
    };
  }
}
