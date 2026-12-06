import { HUB_LANDSCAPE_SCREEN, HUB_SCREEN } from './layout';
import { IN_PLACE, type OverlayPlace } from './overlay-place';
import type { Size } from './viewport-math';

/**
 * Р8b: the hub's grid in one shape for both modes, so the hub's views (the bar, the card, the
 * scene's rides) are drawn from whichever the screen's layout gives (`screen-layout.ts`). Pure: no
 * Phaser here, the numbers and the sums on them are tested.
 */

export interface GridPoint {
  readonly x: number;
  readonly y: number;
}

/** A counter or a button: centre and width. */
export interface GridPill extends GridPoint {
  readonly w: number;
}

/** Where a line of text stands and which way it runs from there. */
export interface GridText extends GridPoint {
  readonly align: 'left' | 'center';
}

export interface HubCardGrid {
  /**
   * The card's backing: `tray` — the bottom panel of portrait (`tray-bg` across the frame, going on
   * down a tall phone); `bubble` — the landscape panel on the right (`wish-bubble`, 9-slice).
   */
  readonly panel: GridPoint & {
    readonly w: number;
    readonly h: number;
    readonly kind: 'tray' | 'bubble';
  };
  readonly portrait: GridPoint & { readonly scale: number };
  readonly name: GridText;
  readonly wish: GridText & { readonly w: number };
  /** The chip row: from `left`, or centred on `centerX`. */
  readonly chips: {
    readonly y: number;
    readonly gap: number;
    readonly roomW: number;
    readonly trialW: number;
    readonly left?: number;
    readonly centerX?: number;
  };
  readonly reward: GridPoint;
  readonly start: GridPill;
  readonly message: GridPoint;
}

export interface HubGrid {
  /** How far the house with its lot is moved against portrait (the world's plan is portrait's). */
  readonly world: { readonly dx: number; readonly dy: number };
  readonly coins: GridPill;
  readonly catalog: GridPill;
  readonly street: GridPill;
  readonly pips: GridPoint;
  readonly settings: GridPoint & { readonly hit: number };
  readonly focus: GridPoint;
  readonly note: GridPoint;
  readonly card: HubCardGrid;
  /**
   * Whether the goal strip has a place under the catalog button. It is hidden by economy.json since
   * 30.10.2026 in both modes; the landscape grid has no place for it at all (§21.2).
   */
  readonly goalStrip: boolean;
  /** Where the settings panel (drawn on the portrait grid) is put: moved, and scaled. */
  readonly settingsPlace: OverlayPlace;
  /** Where the catalog sheet is put, and whether it is the landscape sheet (STYLE §21.8, Р8d). */
  readonly catalogPlace: OverlayPlace;
  readonly catalogLandscape: boolean;
}

/** The portrait hub: HUB_SCREEN as it was before Р8b. */
export const HUB_PORTRAIT: HubGrid = {
  world: { dx: 0, dy: 0 },
  coins: HUB_SCREEN.coins,
  catalog: HUB_SCREEN.catalog,
  street: HUB_SCREEN.street,
  pips: HUB_SCREEN.pips,
  settings: HUB_SCREEN.settings,
  focus: HUB_SCREEN.focus,
  note: HUB_SCREEN.note,
  card: {
    panel: {
      x: 180,
      y: HUB_SCREEN.card.top + HUB_SCREEN.card.h / 2,
      w: 360,
      h: HUB_SCREEN.card.h,
      kind: 'tray',
    },
    portrait: HUB_SCREEN.card.portrait,
    name: { ...HUB_SCREEN.card.name, align: 'left' },
    wish: { ...HUB_SCREEN.card.wish, align: 'left' },
    chips: HUB_SCREEN.card.chips,
    reward: HUB_SCREEN.card.reward,
    start: HUB_SCREEN.card.start,
    message: HUB_SCREEN.card.message,
  },
  goalStrip: true,
  settingsPlace: IN_PLACE,
  catalogPlace: IN_PLACE,
  catalogLandscape: false,
};

/** The landscape hub (STYLE §21.2). */
export const HUB_LANDSCAPE: HubGrid = {
  world: HUB_LANDSCAPE_SCREEN.world,
  coins: HUB_LANDSCAPE_SCREEN.coins,
  catalog: HUB_LANDSCAPE_SCREEN.catalog,
  street: HUB_LANDSCAPE_SCREEN.street,
  pips: HUB_LANDSCAPE_SCREEN.pips,
  settings: HUB_LANDSCAPE_SCREEN.settings,
  focus: HUB_LANDSCAPE_SCREEN.focus,
  note: HUB_LANDSCAPE_SCREEN.note,
  card: {
    panel: { ...HUB_LANDSCAPE_SCREEN.card.panel, kind: 'bubble' },
    portrait: HUB_LANDSCAPE_SCREEN.card.portrait,
    name: { ...HUB_LANDSCAPE_SCREEN.card.name, align: 'center' },
    wish: { ...HUB_LANDSCAPE_SCREEN.card.wish, align: 'center' },
    chips: HUB_LANDSCAPE_SCREEN.card.chips,
    reward: HUB_LANDSCAPE_SCREEN.card.reward,
    start: HUB_LANDSCAPE_SCREEN.card.start,
    message: HUB_LANDSCAPE_SCREEN.card.message,
  },
  goalStrip: false,
  // STYLE §21.9: the settings panel of portrait, every coordinate + (220, -75).
  settingsPlace: { ...HUB_LANDSCAPE_SCREEN.settingsShift, scale: 1 },
  // STYLE §21.8: the landscape sheet over the frame (screen-layout.ts falls back to the fitted
  // portrait sheet while the flag `landscape.catalog` is off).
  catalogPlace: IN_PLACE,
  catalogLandscape: true,
};

/** The left edges of the chips of a row of `widths`: from the grid's `left`, or centred on its `centerX`. */
export function chipLefts(chips: HubCardGrid['chips'], widths: readonly number[]): number[] {
  const total = widths.reduce((sum, w) => sum + w, 0) + chips.gap * Math.max(0, widths.length - 1);
  let left = chips.left ?? (chips.centerX ?? 0) - total / 2;
  return widths.map((w) => {
    const at = left;
    left += w + chips.gap;
    return at;
  });
}

/** The room dots of a house, `count` of them centred on `at` (radius `r`, `gap` between them). */
export function pipCenters(at: GridPoint, count: number, r: number, gap: number): GridPoint[] {
  const width = count * 2 * r + Math.max(0, count - 1) * gap;
  const first = at.x - width / 2 + r;
  return Array.from({ length: count }, (_, i) => ({ x: first + i * (2 * r + gap), y: at.y }));
}

/** A point of the world's plan (portrait's) where the screen shows it: moved by the grid's `world`. */
export function worldToFrame(grid: HubGrid, point: GridPoint): GridPoint {
  return { x: point.x + grid.world.dx, y: point.y + grid.world.dy };
}

/**
 * The background tiles (indices; 0 is the house's own) to lay so that the frame and `bleed` around it
 * are covered, with the world moved by `dx`; while the street pans, the next house's tile (+1 past
 * the last one) too. STYLE §21.3: `ceil(extra / tile)` on each side.
 */
export function hubBackdropTiles(
  frame: Size,
  dx: number,
  tileWidth: number,
  bleed: number,
  panning: boolean,
): number[] {
  const first = Math.floor((-bleed - dx) / tileWidth);
  const last = Math.ceil((frame.width + bleed - dx) / tileWidth) - 1 + (panning ? 1 : 0);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}
