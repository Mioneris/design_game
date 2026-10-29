import { FREE_THEME, type Catalog } from '../domain/catalog';
import type { GameContent } from '../domain/content';
import type { Coins } from '../domain/ids';

export type GoalKind = 'style' | 'theme' | 'variant';

/** The goal bar of the hub (TZ, «Полоска цели»): "until the next purchase: N coins". */
export interface GoalView {
  readonly kind: GoalKind;
  /** Style, theme or variant id. */
  readonly id: string;
  readonly price: Coins;
  readonly coins: Coins;
  /** Coins still missing; 0 when the coins cover the price. */
  readonly remaining: Coins;
  /** Share of the price the coins make, 0..1. */
  readonly progress: number;
  /** The coins cover the nearest purchase: nothing is out of reach, the bar is full. */
  readonly affordable: boolean;
}

interface Position {
  readonly kind: GoalKind;
  readonly id: string;
  readonly price: Coins;
}

/** Everything in the catalog that is still to buy, with its price. */
export function positionsToBuy(
  catalog: Catalog,
  content: GameContent,
  includeVariants = content.economy.goal.includeVariants,
): Position[] {
  const positions: Position[] = [];
  for (const id of content.styles.keys()) {
    if (!catalog.isStyleUnlocked(id))
      positions.push({ kind: 'style', id, price: catalog.stylePrice(id) });
  }
  for (const id of Object.keys(content.economy.themes.prices)) {
    if (id !== FREE_THEME && !catalog.isThemeUnlocked(id)) {
      positions.push({ kind: 'theme', id, price: catalog.themePrice(id) });
    }
  }
  if (includeVariants) {
    for (const variant of content.variants.values()) {
      const price = catalog.variantPrice(variant);
      if (price !== null && !catalog.isOwned(variant)) {
        positions.push({ kind: 'variant', id: variant.id, price });
      }
    }
  }
  return positions;
}

/**
 * The nearest purchase the coins do not cover yet: the cheapest position above the balance. When
 * the coins cover everything that is left, the cheapest of them with a full bar; null when the
 * whole catalog is bought. Variants of closed styles count only when the economy says so.
 */
export function describeGoal(
  catalog: Catalog,
  content: GameContent,
  balance: Coins,
): GoalView | null {
  const positions = positionsToBuy(catalog, content).sort((a, b) => a.price - b.price);
  const target = positions.find((p) => p.price > balance) ?? positions[0];
  if (!target) return null;
  const remaining = Math.max(0, target.price - balance);
  return {
    ...target,
    coins: balance,
    remaining,
    progress: Math.min(1, balance / target.price),
    affordable: remaining === 0,
  };
}
