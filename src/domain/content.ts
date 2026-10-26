import type { Appearance, AppearanceConfig } from './appearance';
import type {
  ClientId,
  Coins,
  HouseId,
  OrderId,
  PaletteId,
  PartSlotId,
  RecipeId,
  RoomTypeId,
  Seed,
  SlotId,
  StyleId,
  TemplateId,
  VariantId,
  ZoneId,
} from './ids';

/** Reference data (T4): loaded from src/content/*.json, never mutated by the game. */

export type DirtKind = 'trash' | 'stain';

/** One slot of a zone's item. The drawing order is the parts' `slotOrder` in the art manifest. */
export interface PartSlot {
  readonly id: PartSlotId;
  /** A recipe may leave an optional slot empty (the stand under a pot). */
  readonly optional: boolean;
  /** Parts drawn in separate passes (the sofa's arms: back, front); empty for a single file. */
  readonly passes: readonly string[];
}

export interface Zone {
  readonly id: ZoneId;
  /** Shared zones exist in every room type (floor, walls, curtains, light, plants). */
  readonly shared: boolean;
  /** The item lights up: the game draws a glow from the attachment points of its parts. */
  readonly glow: boolean;
  readonly slots: readonly PartSlot[];
}

/**
 * The curated set of parts one variant is built from (STYLE §13.4). There is no random mixing:
 * a variant points at exactly one recipe. `parts` maps a slot to the part's base name; the file
 * names follow from the zone's slots (see `recipePartFiles`).
 */
export interface Recipe {
  readonly id: RecipeId;
  readonly roomTypeId: RoomTypeId;
  readonly zoneId: ZoneId;
  readonly parts: Readonly<Record<string, string>>;
}

export interface DirtSpot {
  readonly u: number;
  readonly v: number;
  readonly kinds: readonly DirtKind[];
}

export interface Range {
  readonly min: number;
  readonly max: number;
}

export interface RoomType {
  readonly id: RoomTypeId;
  /** Fixed order: the room walks the player through zones in this order. */
  readonly zones: readonly Zone[];
  readonly grid: { readonly width: number; readonly height: number };
  readonly dirtSpots: readonly DirtSpot[];
  readonly dirtCounts: Readonly<Record<DirtKind, Range>>;
}

export interface Style {
  readonly id: StyleId;
  readonly defaultUnlocked: boolean;
}

export type VariantTier = 'standard' | 'premium';

/** Palette of the premium tier (art/palettes/premium.json); the shape is shared with the zone. */
export const PREMIUM_PALETTE = 'premium' as PaletteId;

interface VariantBase {
  readonly id: VariantId;
  readonly zoneId: ZoneId;
  readonly roomTypeId: RoomTypeId;
  /** A variant is a recipe (which parts) plus a palette (their colours). */
  readonly recipeId: RecipeId;
  readonly palette: PaletteId;
}

/** A style variant: its palette is the style's palette. */
export interface StandardVariant extends VariantBase {
  readonly tier: 'standard';
  readonly styleId: StyleId;
}

/**
 * Unlocked per order by a rewarded ad, never sold in the catalog. Has no style: it counts as the
 * client's main style, whoever the client is.
 */
export interface PremiumVariant extends VariantBase {
  readonly tier: 'premium';
}

export type Variant = StandardVariant | PremiumVariant;

export interface Client {
  readonly id: ClientId;
  readonly nameKey: string;
  readonly portrait: Appearance;
  readonly favoriteStyleId: StyleId;
  /** Scores half as much as the favorite ("also likes"). Never equal to the favorite. */
  readonly secondaryStyleId: StyleId;
}

export interface OrderTemplate {
  readonly id: TemplateId;
  readonly roomTypeIds: readonly RoomTypeId[];
  readonly baseReward: Range;
  readonly weight: number;
}

export interface ManualOrder {
  readonly id: OrderId;
  readonly clientId: ClientId;
  readonly roomTypeIds: readonly RoomTypeId[];
  readonly wishStyleId: StyleId;
  /** Translation key of the client's own line (with `{style}`); without it the common wish is used. */
  readonly wishKey?: string;
  readonly basePayout: Coins;
  readonly seed: Seed;
}

export interface RoomSlot {
  readonly id: SlotId;
  readonly roomTypeId: RoomTypeId;
}

export interface House {
  readonly id: HouseId;
  readonly facadePalette: string;
  readonly slots: readonly RoomSlot[];
}

/** Balance numbers (T16): every value here is a TODO(gate) placeholder in economy.json. */
export interface Economy {
  readonly startingCoins: Coins;
  readonly stars: {
    /** Minimum score for 1, 2 and 3 stars. */
    readonly thresholds: readonly [number, number, number];
    /** Payout multiplier for 0, 1, 2 and 3 stars; every entry must be above zero. */
    readonly multipliers: readonly [number, number, number, number];
  };
  /** Points a chosen variant earns by how well its style fits the client; the score is the mean. */
  readonly scoring: {
    readonly primary: number;
    readonly secondary: number;
    readonly other: number;
  };
  /** Resting mood of the client from the zones chosen so far (share of the best score, 0..1). */
  readonly emotion: {
    /** At or above this share of the best points the client is happy. */
    readonly happyFrom: number;
    /** At or above this (and below `happyFrom`) the client doubts; below it, unhappy. */
    readonly doubtfulFrom: number;
  };
  /** Rewarded ad on the result screen (TZ, «Реклама»). */
  readonly rewarded: {
    /** The payout of the order is paid this many times in all: 2 doubles it (one extra payout). */
    readonly payoutMultiplier: number;
  };
  readonly ads: {
    /** An interstitial follows every N-th finished order; 0 turns it off. */
    readonly interstitialEveryOrders: number;
  };
  readonly cleaning: {
    /** Share of a stain that has to be wiped for the task to count as done. */
    readonly stainDoneThreshold: number;
  };
  readonly generator: {
    readonly baseSeed: Seed;
    /** Chance that a generated order asks for a style the player has not unlocked yet. */
    readonly closedStyleChance: number;
    /** Chance that a generated order goes to a named client whose favorite is the chosen style. */
    readonly namedClientChance: number;
  };
  readonly catalog: {
    readonly stylePrices: Readonly<Record<string, Coins>>;
    readonly variantPrice: Coins;
  };
}

export interface GameContent {
  readonly styles: ReadonlyMap<StyleId, Style>;
  readonly roomTypes: ReadonlyMap<RoomTypeId, RoomType>;
  readonly recipes: ReadonlyMap<RecipeId, Recipe>;
  readonly variants: ReadonlyMap<VariantId, Variant>;
  readonly clients: ReadonlyMap<ClientId, Client>;
  readonly appearance: AppearanceConfig;
  readonly templates: readonly OrderTemplate[];
  readonly manualOrders: readonly ManualOrder[];
  readonly houses: readonly House[];
  readonly economy: Economy;
}
