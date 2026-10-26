/** T9: base portrait resolution. A sprite is shown at 1 / its atlas's `textureScale` (art manifest). */
export const BASE_WIDTH = 360;
export const BASE_HEIGHT = 640;

/**
 * T9: the canvas is the base times this and the camera zooms by it, so world coordinates stay in
 * the 360 x 640 base. 2 gives 720 x 1280; 1.5 (540 x 960) is the fallback if FPS drops on a phone.
 */
export const RENDER_ZOOM = 2;
export const CANVAS_WIDTH = BASE_WIDTH * RENDER_ZOOM;
export const CANVAS_HEIGHT = BASE_HEIGHT * RENDER_ZOOM;

/**
 * Room screen grid in base px (prototypes/ui.html, STYLE §12): top bar 0-48, portrait and bubble
 * 50-122, the room 116-447, the tray 212 high at the bottom. Elements are placed by their centre
 * (the UI kit's anchor is the centre of the frame), except where noted.
 */
export const SCREEN = {
  back: { x: 30, y: 29 },
  /** Room tabs: left edge of the first, gap, centre line. */
  roomTabs: { left: 58, gap: 8, y: 30, widthOn: 84, widthOff: 72 },
  portrait: { x: 44, y: 79, scale: 0.62 },
  bubble: { x: 219, y: 82, w: 262, h: 60, tail: { x: 85, y: 83 }, text: { x: 100, w: 238 } },
  tray: { top: 428, h: 212 },
  /**
   * The window the room is seen through, between the top bar and the tray (the portrait and the
   * bubble lie over it). The room camera and its drag work here; its middle is where the camera's
   * focus point sits.
   */
  roomWindow: { left: 0, top: 50, right: 360, bottom: 428 },
  /**
   * Where a dragged piece of trash can be held and delivered: the room window below the portrait
   * and the bubble (they end at 122). The delivery area is this minus the room's silhouette.
   */
  deliveryWindow: { left: 0, top: 122, right: 360, bottom: 428 },
  /** Zoom "+" and "-": a column at the right edge, clear of the bubble and the tray. */
  zoomButtons: { x: 330, plusY: 150, minusY: 196, width: 44, scale: 0.9 },
  /** Zone tabs: top edge of the strip, first tab's left edge, gap. */
  zoneStrip: { top: 432, left: 14, gap: 6, widthMin: 66, pad: 24 },
  /** Cards: top edge of the row, first card's left edge, gap, size; the window holds the miniature. */
  cards: { top: 474, left: 18, gap: 9, w: 66, window: { dx: 0, dy: -8, w: 48, h: 40 } },
  counter: { x: 52, y: 594, w: 72 },
  done: { x: 269, y: 592, w: 150 },
} as const;

/** Where the room camera's focus point is shown: the middle of the room window. */
export const ROOM_ANCHOR = {
  x: (SCREEN.roomWindow.left + SCREEN.roomWindow.right) / 2,
  y: (SCREEN.roomWindow.top + SCREEN.roomWindow.bottom) / 2,
} as const;

/** Font of the game until the local one lands (Ф8): system sans-serif with Cyrillic. */
export const FONT_FAMILY = 'sans-serif';
export const INK = '#3a2f55';
