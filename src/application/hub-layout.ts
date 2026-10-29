/**
 * Layout of the hub scene (content/hub.json): which art goes where. Positions are art, not game
 * rules, but they are content (T4), so the gallery and the scene read the same file.
 */
export interface HubPlacement {
  readonly asset: string;
  /** Floor cell on the lot (the lot's iso grid). */
  readonly u: number;
  readonly v: number;
}

export interface HubLayout {
  /** Screen point of the lot's corner (0, 0) in the 360 x 640 base. */
  readonly origin: { readonly x: number; readonly y: number };
  /** Colour of the ground behind the background tiles (the page beside the canvas): the `field` token of the hub palettes. */
  readonly fieldColor: string;
  /** Colour of the veil that covers the screen at the end of a zoom into a window: the lit `glasslit` token. */
  readonly veilColor: string;
  /** Tiles repeated sideways (360 wide), bottom to top: sky, hills. */
  readonly background: readonly string[];
  readonly clouds: readonly { readonly asset: string; readonly x: number; readonly y: number }[];
  readonly lot: string;
  readonly house: {
    /** Windows the facade declares as `window.0` … `window.<n-1>`: one per room slot. */
    readonly windowSlots: number;
    readonly flowers: string;
    /** Points of the porch the flowers stand at. */
    readonly flowerPoints: readonly string[];
  };
  readonly scenery: readonly HubPlacement[];
  readonly smoke: {
    readonly asset: string;
    readonly puffs: readonly { readonly dx: number; readonly dy: number; readonly scale: number }[];
  };
  readonly butterflies: {
    readonly asset: string;
    readonly spots: readonly { readonly x: number; readonly y: number }[];
  };
  /** The order badge: offset from the centre of the window it marks. */
  readonly mark: { readonly asset: string; readonly dx: number; readonly dy: number };
  /** The world themes: their order and decor. */
  readonly themes: WorldThemes;
}

/** What a decor piece of a world theme does (STYLE §17.5); the numbers of each are feel values. */
export type DecorMove =
  | 'drift'
  | 'twinkle'
  | 'pulse'
  | 'bat'
  | 'ghost'
  | 'float'
  | 'hop'
  | 'bob'
  | 'sway'
  | 'meteor'
  | 'flake'
  | 'petal';

/** A decor piece in the sky or behind the hills, at a screen point of the 360 x 640 base. */
export interface DecorSpot {
  /** Short name: the art is `decor-<theme>-<asset>`. */
  readonly asset: string;
  readonly x: number;
  readonly y: number;
  /** Negative: mirrored. */
  readonly scale: number;
  readonly move?: DecorMove;
  /** Period against the feel value of the move (default 1). */
  readonly k?: number;
}

/** A decor piece on the lot, at a floor cell; it sorts with the fence and the scenery. */
export interface DecorCell {
  readonly asset: string;
  readonly u: number;
  readonly v: number;
  readonly scale: number;
  /** Height above the floor, px. */
  readonly z?: number;
  readonly move?: DecorMove;
}

/** Many copies of one small piece falling through the whole scene (snow, petals). */
export interface DecorFront {
  readonly asset: string;
  readonly count: number;
  readonly seed: number;
  readonly minScale: number;
  readonly maxScale: number;
  readonly move: 'flake' | 'petal';
}

export interface ThemeDecor {
  /** The ordinary clouds are not drawn (the theme has clouds of its own). */
  readonly noClouds?: boolean;
  /** Between the sky and the hills. */
  readonly far?: readonly DecorSpot[];
  /** Over the clouds. */
  readonly sky?: readonly DecorSpot[];
  readonly lot?: readonly DecorCell[];
  readonly front?: DecorFront;
}

/** The world themes (content/world-themes.json, STYLE §17). */
export interface WorldThemes {
  /** The theme everyone has: the day palettes. */
  readonly free: string;
  /** The themes sold in the catalog, in the order of its tab. */
  readonly paid: readonly string[];
  /** A decor piece at or past this floor cell is in the front corner and is drawn over the fence. */
  readonly front: { readonly u: number; readonly v: number };
  readonly decor: Readonly<Record<string, ThemeDecor>>;
}
