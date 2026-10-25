import type {
  ClientId,
  Coins,
  HouseId,
  OrderId,
  PaletteId,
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

export interface Zone {
  readonly id: ZoneId;
  /** Shared zones exist in every room type (floor, walls, curtains, light, plants). */
  readonly shared: boolean;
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
  /** A variant is a zone plus a palette: the zone's shape is drawn once, the palette recolors it. */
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
  readonly portrait: { readonly skin: string; readonly hair: string; readonly outfit: string };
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
  readonly cleaning: {
    /** Share of a stain that has to be wiped for the task to count as done. */
    readonly stainDoneThreshold: number;
  };
  readonly generator: {
    readonly baseSeed: Seed;
    /** Chance that a generated order asks for a style the player has not unlocked yet. */
    readonly closedStyleChance: number;
  };
  readonly catalog: {
    readonly stylePrices: Readonly<Record<string, Coins>>;
    readonly variantPrice: Coins;
  };
}

export interface GameContent {
  readonly styles: ReadonlyMap<StyleId, Style>;
  readonly roomTypes: ReadonlyMap<RoomTypeId, RoomType>;
  readonly variants: ReadonlyMap<VariantId, Variant>;
  readonly clients: ReadonlyMap<ClientId, Client>;
  readonly templates: readonly OrderTemplate[];
  readonly manualOrders: readonly ManualOrder[];
  readonly houses: readonly House[];
  readonly economy: Economy;
}
