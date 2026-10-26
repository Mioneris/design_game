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
    /** Parts of the house at the lot's anchor, in drawing order (`slotOrder`). */
    readonly parts: readonly string[];
    readonly fence: string;
    /** Windows the facade declares as `window.0` … `window.<n-1>`: one per room slot. */
    readonly windowSlots: number;
    readonly windowClosed: string;
    readonly windowOpen: string;
    /** `<prefix><look>`: the window of a finished room, look = palette of its curtains. */
    readonly windowDonePrefix: string;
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
}
