import layout from '../content/layout.json';
import type { Point, Rect } from './camera-math';
import type { GridPill, GridPoint } from './hub-grid';
import {
  BASE_HEIGHT,
  BASE_WIDTH,
  RESULT_SCREEN,
  ROOM_ANCHOR,
  ROOM_LANDSCAPE_SCREEN,
  SCREEN,
} from './layout';
import { IN_PLACE, type OverlayPlace } from './overlay-place';
import type { Size } from './viewport-math';

/**
 * Р8c: the grid of the room screen and of the result in one shape for both modes, so the scene and
 * its views draw from whichever the screen's layout gives (`screen-layout.ts`). Portrait is SCREEN
 * and RESULT_SCREEN as before Р8c; landscape is STYLE §21.4-§21.7. Pure: no Phaser here.
 */

/** Numbers of a literal (`as const`) grid widened, so a grid built by a sum has the same type. */
type Widen<T> = T extends number
  ? number
  : T extends readonly (infer U)[]
    ? readonly Widen<U>[]
    : T extends object
      ? { readonly [K in keyof T]: Widen<T[K]> }
      : T;

/**
 * The result screen (STYLE §18.2): RESULT_SCREEN, or the same moved into the landscape frame
 * (§21.7). `panelBelow`: the panel goes on down past the frame (portrait: it stands on the frame's
 * lower edge; landscape: it ends 18 px above it).
 */
export type ResultGrid = Widen<typeof RESULT_SCREEN> & { readonly panelBelow: boolean };

/** The client: the portrait and the bubble with its tail; the text runs from `text.x`, `text.w` wide. */
export interface ClientSpot {
  readonly portrait: GridPoint & { readonly scale: number };
  readonly bubble: GridPoint & {
    readonly w: number;
    readonly h: number;
    readonly tail: GridPoint & { readonly angle: number };
    readonly text: { readonly x: number; readonly w: number };
  };
}

/** The zone tabs: a row that scrolls sideways (portrait), or a column with a fixed step (landscape). */
export type ZoneTabsGrid =
  | {
      readonly kind: 'row';
      readonly top: number;
      readonly left: number;
      readonly gap: number;
      readonly widthMin: number;
      readonly pad: number;
    }
  | {
      readonly kind: 'column';
      readonly x: number;
      readonly w: number;
      /** Centre of the first tab, and the step down to the next one. */
      readonly first: number;
      readonly step: number;
    };

export interface TrayGrid {
  /**
   * `strip`: the bottom panel of portrait (`tray-bg` across the frame, on down a tall phone);
   * `panel`: the landscape panel on the right (`wish-bubble`, 9-slice).
   */
  readonly kind: 'strip' | 'panel';
  readonly panel: GridPoint & { readonly w: number; readonly h: number };
  /** Where the tray, its tabs and "Done" come in from when the room is clean (a slide by this). */
  readonly reveal: { readonly dx: number; readonly dy: number };
}

/** The cards: the card's width, the miniature's window against its centre, the slots' top-left corners. */
export interface CardsGrid {
  readonly w: number;
  readonly window: {
    readonly dx: number;
    readonly dy: number;
    readonly w: number;
    readonly h: number;
  };
  /** Top-left corner of each card's place; a card is drawn `size / 2` from it. */
  readonly slots: readonly GridPoint[];
}

export interface RoomGrid {
  readonly frame: Size;
  readonly back: GridPoint;
  readonly settings: GridPoint & { readonly hit: number };
  readonly roomTabs: {
    readonly left: number;
    readonly gap: number;
    readonly y: number;
    readonly widthOn: number;
    readonly widthOff: number;
  };
  readonly client: ClientSpot;
  /** Where the camera's focus point is shown: while cleaning, once the tray is in, on the result. */
  readonly anchor: { readonly clean: Point; readonly furnish: Point; readonly result: Point };
  /** The window the camera works in (its drag, pinch and wheel) and keeps the zoomed room inside. */
  readonly roomWindow: Rect;
  /** Where trash is held and delivered (minus the room's silhouette). */
  readonly deliveryWindow: Rect;
  readonly tray: TrayGrid;
  readonly zoneTabs: ZoneTabsGrid;
  readonly cards: CardsGrid;
  readonly counter: GridPill;
  readonly cleanCounter: GridPill;
  readonly done: GridPill;
  readonly autoClean: GridPoint & {
    readonly label: { readonly gap: number; readonly w: number; readonly side: 'left' | 'right' };
  };
  readonly hint: GridPoint & {
    readonly h: number;
    readonly pad: number;
    readonly fingerScale: number;
    readonly depth: number;
  };
  readonly note: GridPoint;
  /** Overlays drawn on the portrait grid: the settings, the catalog, the gift's choice. */
  readonly settingsPlace: OverlayPlace;
  readonly catalogPlace: OverlayPlace;
  /** The catalog is the landscape sheet (STYLE §21.8, Р8d). */
  readonly catalogLandscape: boolean;
  readonly giftPlace: OverlayPlace;
  readonly result: ResultGrid;
  /** The client on the result (portrait: where it stood in the room). */
  readonly resultClient: ClientSpot;
}

const PORTRAIT_FRAME: Size = { width: BASE_WIDTH, height: BASE_HEIGHT };

const PORTRAIT_CLIENT: ClientSpot = {
  portrait: SCREEN.portrait,
  bubble: {
    x: SCREEN.bubble.x,
    y: SCREEN.bubble.y,
    w: SCREEN.bubble.w,
    h: SCREEN.bubble.h,
    tail: { ...SCREEN.bubble.tail, angle: 90 },
    text: SCREEN.bubble.text,
  },
};

/** The portrait room: SCREEN and RESULT_SCREEN as they were before Р8c. */
export const ROOM_PORTRAIT: RoomGrid = {
  frame: PORTRAIT_FRAME,
  back: SCREEN.back,
  settings: SCREEN.settings,
  roomTabs: SCREEN.roomTabs,
  client: PORTRAIT_CLIENT,
  anchor: { clean: ROOM_ANCHOR, furnish: ROOM_ANCHOR, result: ROOM_ANCHOR },
  roomWindow: SCREEN.roomWindow,
  deliveryWindow: SCREEN.deliveryWindow,
  tray: {
    kind: 'strip',
    panel: {
      x: BASE_WIDTH / 2,
      y: SCREEN.tray.top + SCREEN.tray.h / 2,
      w: BASE_WIDTH,
      h: SCREEN.tray.h,
    },
    reveal: { dx: 0, dy: SCREEN.tray.h },
  },
  zoneTabs: { kind: 'row', ...SCREEN.zoneStrip },
  cards: {
    w: SCREEN.cards.w,
    window: SCREEN.cards.window,
    // Four in a row, as many as a zone ever offers (3 styles and the premium one).
    slots: [0, 1, 2, 3].map((i) => ({
      x: SCREEN.cards.left + i * (SCREEN.cards.w + SCREEN.cards.gap),
      y: SCREEN.cards.top,
    })),
  },
  counter: SCREEN.counter,
  cleanCounter: SCREEN.cleanCounter,
  done: SCREEN.done,
  autoClean: { ...SCREEN.autoClean, label: { ...SCREEN.autoClean.label, side: 'left' } },
  hint: SCREEN.hint,
  note: { x: BASE_WIDTH / 2, y: SCREEN.tray.top - 34 },
  settingsPlace: IN_PLACE,
  catalogPlace: IN_PLACE,
  catalogLandscape: false,
  giftPlace: IN_PLACE,
  result: { ...RESULT_SCREEN, panelBelow: true },
  resultClient: PORTRAIT_CLIENT,
};

/** The result's grid moved by (dx, dy): every coordinate of the panel and what is on it (§21.7). */
export function shiftResult(grid: ResultGrid, dx: number, dy: number): ResultGrid {
  const p = <T extends { readonly x: number; readonly y: number }>(at: T): T => ({
    ...at,
    x: at.x + dx,
    y: at.y + dy,
  });
  const { buttons } = grid;
  return {
    ...grid,
    panel: {
      ...p(grid.panel),
      top: grid.panel.top + dy,
      left: grid.panel.left + dx,
      right: grid.panel.right + dx,
    },
    ribbon: p(grid.ribbon),
    stars: grid.stars.map(p),
    zones: p(grid.zones),
    payout: { ...p(grid.payout), xWithOffer: grid.payout.xWithOffer + dx },
    offer: p(grid.offer),
    buttons: {
      y: buttons.y + dy,
      next: { ...buttons.next, x: buttons.next.x + dx, xPlain: buttons.next.xPlain + dx },
      double: { ...buttons.double, x: buttons.double.x + dx },
      pair: {
        next: {
          ...buttons.pair.next,
          x: buttons.pair.next.x + dx,
          xPlain: buttons.pair.next.xPlain + dx,
        },
        hub: {
          ...buttons.pair.hub,
          x: buttons.pair.hub.x + dx,
          xPlain: buttons.pair.hub.xPlain + dx,
        },
        double: { ...buttons.pair.double, x: buttons.pair.double.x + dx },
      },
    },
    streak: {
      ...p(grid.streak),
      zonesY: grid.streak.zonesY + dy,
      payoutY: grid.streak.payoutY + dy,
    },
    confettiY: grid.confettiY + dy,
  };
}

const L = ROOM_LANDSCAPE_SCREEN;

/** A bubble of the landscape grid: the text starts `pad` in from its left edge. */
function bubbleOf(b: {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly tail: { readonly x: number; readonly y: number; readonly angle: number };
  readonly pad: number;
  readonly textW: number;
}): ClientSpot['bubble'] {
  return {
    x: b.x,
    y: b.y,
    w: b.w,
    h: b.h,
    tail: b.tail,
    text: { x: b.x - b.w / 2 + b.pad, w: b.textW },
  };
}

/** The landscape room and result (STYLE §21.4-§21.7); the delivery area is layout.json's (§21.5). */
export const ROOM_LANDSCAPE: RoomGrid = {
  frame: L.frame,
  back: L.back,
  settings: L.settings,
  roomTabs: L.roomTabs,
  client: { portrait: L.portrait, bubble: bubbleOf(L.bubble) },
  anchor: L.anchor,
  roomWindow: L.roomWindow,
  deliveryWindow: layout.landscapeRoom.deliveryWindow,
  tray: {
    kind: 'panel',
    panel: { x: L.tray.x, y: L.tray.y, w: L.tray.w, h: L.tray.h },
    reveal: { dx: L.tray.slideX, dy: 0 },
  },
  zoneTabs: { kind: 'column', ...L.zoneTabs },
  cards: {
    w: L.cards.w,
    window: SCREEN.cards.window,
    // The card's picture is 74 high (76 with the trial or premium mark): its top 37 above the centre.
    slots: L.cards.centres.map((c) => ({ x: c.x - L.cards.w / 2, y: c.y - 37 })),
  },
  counter: L.counter,
  cleanCounter: L.cleanCounter,
  done: L.done,
  autoClean: { ...L.autoClean, label: { ...L.autoClean.label, side: 'right' } },
  hint: L.hint,
  note: L.note,
  settingsPlace: { ...L.settingsShift, scale: 1 },
  // STYLE §21.8 (screen-layout.ts falls back to the fitted portrait sheet while the flag is off).
  catalogPlace: IN_PLACE,
  catalogLandscape: true,
  giftPlace: { ...L.giftShift, scale: 1 },
  result: {
    ...shiftResult(ROOM_PORTRAIT.result, L.resultShift.x, L.resultShift.y),
    counter: RESULT_SCREEN.counter,
    gift: L.gift,
    chip: L.chip,
    panelBelow: false,
  },
  resultClient: { portrait: L.resultPortrait, bubble: bubbleOf(L.resultBubble) },
};

/** Centre of the tab of the `index`-th zone of a column grid. */
export function columnTabCentre(
  tabs: Extract<ZoneTabsGrid, { kind: 'column' }>,
  index: number,
): GridPoint {
  return { x: tabs.x, y: tabs.first + index * tabs.step };
}

/** Centre of the card in slot `index` drawn `height` high; null when the grid has no such slot. */
export function cardCentre(cards: CardsGrid, index: number, height: number): GridPoint | null {
  const slot = cards.slots[index];
  return slot ? { x: slot.x + cards.w / 2, y: slot.y + height / 2 } : null;
}

/**
 * Where the camera's focus point is shown in a stage of the room: the result, the tray in (the room
 * is clean), or the cleaning.
 */
export function anchorOf(grid: RoomGrid, stage: 'clean' | 'furnish' | 'result'): Point {
  return grid.anchor[stage];
}
