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

/** Dirt that sits on a cell of the floor grid (`RoomType.dirtSpots`). */
export type SpotKind = 'trash' | 'stain';

/**
 * What a cleaning task is. Two gestures serve all five: dragging (trash, old furniture) and wiping
 * (stains, wallpaper, floor); the table of kinds to gestures is `application/dirt-mechanics.ts`.
 */
export type DirtKind = SpotKind | 'furniture' | 'wallpaper' | 'floor';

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
  /** The default form of each slot. */
  readonly parts: Readonly<Record<string, string>>;
  /**
   * Further forms of a slot (STYLE §13.9: the second legs, the second shade). Which form an order
   * shows is `lookOf`; a slot without an entry has the one form in `parts`.
   */
  readonly altForms: Readonly<Record<string, readonly string[]>>;
}

export interface DirtSpot {
  readonly u: number;
  readonly v: number;
  readonly kinds: readonly SpotKind[];
}

/** The wall a wallpaper task belongs to: left (`L`) or right (`R`) as the room is drawn. */
export type WallPlane = 'L' | 'R';

/** A piece of old furniture that may become a task: `id` is the name of its art asset. */
export interface FurnitureSpot {
  readonly id: string;
  readonly u: number;
  readonly v: number;
}

/** Tasks that are not tied to a cell of the dirt grid: pieces of the room itself. */
export interface RoomRemovals {
  /** Every piece of old furniture of the room: the pool the tasks are drawn from (`furnitureCountFor`). */
  readonly furniture: readonly FurnitureSpot[];
  readonly wallPlanes: readonly WallPlane[];
  readonly wallpaperCount: Range;
}

export interface Range {
  readonly min: number;
  readonly max: number;
}

export interface RoomType {
  readonly id: RoomTypeId;
  /** Walls and floor are tile (the bathroom): tile is broken, wallpaper and boards are torn off. */
  readonly tiled: boolean;
  /** Fixed order: the room walks the player through zones in this order. */
  readonly zones: readonly Zone[];
  readonly grid: { readonly width: number; readonly height: number };
  readonly dirtSpots: readonly DirtSpot[];
  readonly dirtCounts: Readonly<Record<SpotKind, Range>>;
  readonly removals: RoomRemovals;
}

export interface Style {
  readonly id: StyleId;
  readonly defaultUnlocked: boolean;
}

export type VariantTier = 'standard' | 'premium';

/**
 * What a finished room shows in its window of the hub when its curtains are premium: the old
 * premium window (the premium palettes of the recipes have no window of their own).
 */
export const PREMIUM_PALETTE = 'premium' as PaletteId;

interface VariantBase {
  readonly id: VariantId;
  readonly zoneId: ZoneId;
  readonly roomTypeId: RoomTypeId;
  readonly styleId: StyleId;
  readonly palette: PaletteId;
}

/**
 * A style variant: its palette is the style's palette and it has two or more recipes (A, B); which
 * one an order shows is a pure function of the order's seed (`lookOf`).
 */
export interface StandardVariant extends VariantBase {
  readonly tier: 'standard';
  readonly recipeIds: readonly RecipeId[];
}

/**
 * One premium look: a premium recipe of the style in one of the four premium palettes (TZ, «Премиум
 * в стиле клиента»). Unlocked per order by a rewarded ad, never sold in the catalog; the look an ad
 * shows is offered by `offerGift`. It counts as the client's main style, with a bonus.
 */
export interface PremiumVariant extends VariantBase {
  readonly tier: 'premium';
  readonly recipeId: RecipeId;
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

/** A generated order of one room; two-room orders are made from two of these (`twoRoomChance`). */
export interface OrderTemplate {
  readonly id: TemplateId;
  readonly roomTypeIds: readonly RoomTypeId[];
  readonly baseReward: Range;
  readonly weight: number;
}

/**
 * A fixed set of cleaning for a manual order (Р6a, «витрина»): instead of the part of the pool the
 * seed picks, the room has all its old furniture (or none), exactly these walls and a floor as
 * given. Trash and stains come by the room's usual ranges unless a count is given (Р7: the first
 * order, two pieces of trash and one stain).
 */
export interface FixedCleaning {
  readonly furniture: 'all' | 'none';
  readonly wallpaper: readonly WallPlane[];
  readonly floor: boolean;
  readonly trash?: number;
  readonly stain?: number;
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
  /** Fixed set of cleaning; without it the seed picks from the pool as for any order. */
  readonly cleaning?: FixedCleaning;
  /**
   * Zones already furnished in the client's style when the room is clean (Р7: the first order has
   * only floor, walls, bath and sink to choose). They are not chosen by the player and not scored.
   */
  readonly presetZones?: readonly ZoneId[];
}

export interface RoomSlot {
  readonly id: SlotId;
  readonly roomTypeId: RoomTypeId;
}

/** The forms a house is built of (STYLE §14.3); `windows` is the one form of all four windows. */
export interface HouseShape {
  readonly body: string;
  readonly roof: string;
  readonly windows: string;
  readonly door: string;
  readonly porch: string;
  readonly fence: string;
  readonly chimney: string;
}

export interface House {
  readonly id: HouseId;
  readonly facadePalette: string;
  readonly shape: HouseShape;
  readonly slots: readonly RoomSlot[];
}

/**
 * How the houses after the fixed ones are made (STYLE §14.6, Ф9.4). Lists are in the order of the
 * table of §14.3: a roll picks from them with equal chance, so reordering a list changes every
 * house of the street.
 */
export interface HouseGeneratorConfig {
  readonly forms: { readonly [part in keyof HouseShape]: readonly string[] };
  /** Facade palettes in the order of art/src/hub/palettes/tokens.json. */
  readonly palettes: readonly string[];
  /** Room types in the order the rooms of a house come in. */
  readonly roomTypes: readonly RoomTypeId[];
  readonly minRooms: number;
  readonly maxRooms: number;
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
    /** A premium look of the client's main style (TZ: 1.25); the client's face counts it as `primary`. */
    readonly premium: number;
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
    /** The gift a watched ad turns the premium card into (TZ, «Награда за ролик: подарок и выбор из трёх»). */
    readonly gift: {
      /** Premium looks offered to choose from (3; fewer when the zone has fewer). */
      readonly options: number;
      /** At least this many different recipes among them: the looks differ in form, not only in colour. */
      readonly minRecipes: number;
      /** How many of the latest offered looks are kept out of the next offer (when enough remain). */
      readonly recentMemory: number;
    };
  };
  readonly cleaning: {
    /** Share of a stain that has to be wiped for the task to count as done. */
    readonly stainDoneThreshold: number;
    /** Chance that the floor of a room is ruined and has to be torn up (a roll per room, by seed). */
    readonly floorDamagedChance: number;
    /** Share of a room's old furniture that becomes tasks in an order, as fractions of 1 (0.6 to 1). */
    readonly furnitureShare: { readonly min: number; readonly max: number };
    /** At least this many pieces of furniture are tasks (a room with fewer has all of them). */
    readonly furnitureMin: number;
  };
  readonly generator: {
    readonly baseSeed: Seed;
    /** Chance that a generated order asks for a style the player has not unlocked yet. */
    readonly closedStyleChance: number;
    /** Chance that a generated order goes to a named client whose favorite is the chosen style. */
    readonly namedClientChance: number;
    /** Chance that a generated order asks for two rooms, when the open house still has two. */
    readonly twoRoomChance: number;
    /** A two-room order pays the sum of the bases of its rooms times this. */
    readonly twoRoomBonus: number;
    /** Chance that the second room of a pair wants another style, when 2+ styles are open (Р7). */
    readonly mixedRoomsChance: number;
    /** The same main style comes at most this many orders in a row while another is playable (Р7). */
    readonly maxSameStyleInRow: number;
  };
  /**
   * A style just bought (Р7): the next generated order is in it for sure, the `orders` after it
   * choose it with probability `weight`.
   */
  readonly styleBoost: { readonly orders: number; readonly weight: number };
  /**
   * Orders in a row in one run of the game pay more (Р7): the n-th order of the run is paid times
   * `multipliers[n - 1]`, the last one past the end. Not saved: a reload starts over.
   */
  readonly streak: { readonly multipliers: readonly number[] };
  /**
   * Every `every`-th order finished in a run brings a parcel (Р7): coins (`coins`, weighted
   * amounts) or, with weight `variantWeight`, a closed variant of the catalog when there is one.
   */
  readonly sessionGift: {
    readonly every: number;
    readonly variantWeight: number;
    readonly coins: readonly { readonly amount: Coins; readonly weight: number }[];
  };
  readonly catalog: {
    readonly stylePrices: Readonly<Record<string, Coins>>;
    readonly variantPrice: Coins;
  };
  /** World themes (TZ, «Тема мира»): the ones sold, by id; the free day theme has no price. */
  readonly themes: { readonly prices: Readonly<Record<string, Coins>> };
  /** The goal bar of the hub (TZ, «Полоска цели»). */
  readonly goal: {
    /** Variants of closed styles count as goals too (off: they would pin the bar to their price). */
    readonly includeVariants: boolean;
    /** Whether the hub shows the bar; off since 30.10.2026 (Ильяс: unclear what it saves for). */
    readonly visible: boolean;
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
  /** The houses written by hand, first on the street. */
  readonly houses: readonly House[];
  /** Null: the street ends with `houses`. Otherwise it goes on with houses made by the generator. */
  readonly houseGenerator: HouseGeneratorConfig | null;
  readonly economy: Economy;
}
