/** T9: base portrait resolution. A sprite is shown at 1 / its atlas's `textureScale` (art manifest). */
export const BASE_WIDTH = 360;
export const BASE_HEIGHT = 640;

/**
 * T9: canvas pixels per base unit of the frame at most, and the resolution of the textures the game
 * draws itself (texts, the curtain, the snapshot of "before"). 2 is the 720 x 1280 frame of before;
 * 1.5 (540 x 960) is the fallback if FPS drops on a phone. Since Р8a the canvas covers the window
 * and the camera's zoom follows it (`viewport-math.ts`), up to this.
 */
export const RENDER_ZOOM = renderZoom();

/**
 * 2, the shipped value. A dev or preview build takes `?zoom=1.5` from the address (1 to 2) to try
 * the fallback on a phone without a rebuild; the production build ignores the address.
 */
function renderZoom(): number {
  if (typeof __DEV_PANEL__ === 'undefined' || !__DEV_PANEL__ || typeof location === 'undefined') {
    return 2;
  }
  const asked = Number(new URLSearchParams(location.search).get('zoom'));
  return asked >= 1 && asked <= 2 ? asked : 2;
}

/**
 * Room screen grid in base px (prototypes/ui.html, STYLE §12): top bar 0-48, portrait and bubble
 * 50-122, the room 116-447, the tray 212 high at the bottom. Elements are placed by their centre
 * (the UI kit's anchor is the centre of the frame), except where noted.
 */
export const SCREEN = {
  back: { x: 30, y: 29 },
  /**
   * The gear of the settings at the right end of the top bar (Р3, rule 3.3.3: the sound switch is
   * reachable from the room); where the hub has its gear, its touch area a finger wide.
   */
  settings: { x: 338, y: 26, hit: 44 },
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
  /** The auto-clean button (Ф12.16): the "+" slot, which is empty during the cleaning; 8 px below the bubble. */
  autoClean: { x: 330, y: 152, label: { gap: 8, w: 118 } },
  /** Zone tabs: top edge of the strip, first tab's left edge, gap. */
  zoneStrip: { top: 432, left: 14, gap: 6, widthMin: 66, pad: 24 },
  /** Cards: top edge of the row, first card's left edge, gap, size; the window holds the miniature. */
  cards: { top: 474, left: 18, gap: 9, w: 66, window: { dx: 0, dy: -8, w: 48, h: 40 } },
  counter: { x: 52, y: 594, w: 72 },
  /** The cleaning's "N of M" while the tray is away: over the room's far corner, clear of the bubble (ends at 122). */
  cleanCounter: { x: 52, y: 142, w: 72 },
  /**
   * Tutorial (Ф8a): the caption pill over the lower edge of the room window, and the finger's
   * scale. The pill is as wide as its text plus `pad` on both sides.
   */
  hint: { x: 180, y: 410, h: 28, pad: 14, fingerScale: 0.85, depth: 500 },
  done: { x: 269, y: 592, w: 150 },
} as const;

/**
 * Hub screen grid in base px: the same top bar and bottom panel as the room's, with the diorama of
 * the house between them (the lot ends at y 424, the panel begins at 428).
 */
export const HUB_SCREEN = {
  /** Top bar: coin counter on the left, street progress on the right. */
  coins: { x: 58, y: 26, w: 92 },
  street: { x: 266, y: 26, w: 92 },
  /** The gear that opens the settings; its touch area is wider than the picture. */
  settings: { x: 338, y: 26, hit: 44 },
  /** The catalog button hangs under the coin counter; the rooms' dots under the street counter. */
  catalog: { x: 58, y: 64, w: 92 },
  pips: { x: 266, y: 51 },
  /** The note «house N done» over the scene. */
  note: { x: 180, y: 96 },
  /** The point a window is brought to by the zoom: the middle of the scene above the card. */
  focus: { x: 180, y: 240 },
  /** Order card: portrait, name, wish, chips, reward and the button. */
  card: {
    top: 428,
    h: 212,
    portrait: { x: 58, y: 500, scale: 0.72 },
    name: { x: 112, y: 466 },
    wish: { x: 112, y: 490, w: 232 },
    chips: { left: 112, y: 532, gap: 6, roomW: 80, trialW: 62 },
    reward: { x: 300, y: 532 },
    start: { x: 180, y: 592, w: 220 },
    message: { x: 180, y: 534 },
  },
} as const;

/**
 * Р8b: the hub in the landscape frame 800 × 450 (STYLE §21.2, prototypes/landscape.html, screen
 * «Хаб»; base px, centres). The house and its lot are drawn as in portrait, at scale 1, moved by
 * `world`; the top bar is split to the frame's corners; the order card is a panel on the right.
 */
export const HUB_LANDSCAPE_SCREEN = {
  /** The landscape frame (STYLE §21.1); layout.json's `landscapeFrame` must agree (a test checks). */
  frame: { width: 800, height: 450 },
  /** STYLE §21.9: the settings panel is portrait's, every coordinate plus this. */
  settingsShift: { x: 220, y: -75 },
  /** The house with its lot, moved against portrait: the house's centre at x 264, the lot ends at y 432. */
  world: { dx: 84, dy: 8 },
  coins: { x: 58, y: 26, w: 92 },
  catalog: { x: 58, y: 64, w: 92 },
  street: { x: 686, y: 26, w: 92 },
  /** The dots of the house's rooms under the street counter (4 of them: 58 × 10). */
  pips: { x: 686, y: 51 },
  settings: { x: 778, y: 26, hit: 44 },
  /**
   * The zoom brings a window here: the middle of the scene left of the card (x 0-516) and under the
   * top bar (y 48-450). Not in §21 (decided by Claude, R8b report).
   */
  focus: { x: 258, y: 249 },
  /** The note «house N done»: over the house (not in §21, decided by Claude). */
  note: { x: 264, y: 104 },
  card: {
    /** The panel (`wish-bubble`, 9-slice): x 516-792, y 64-442. */
    panel: { x: 654, y: 253, w: 276, h: 378 },
    portrait: { x: 654, y: 140, scale: 0.9 },
    name: { x: 654, y: 224 },
    wish: { x: 654, y: 258, w: 244 },
    /** Room chips and «Trial» in one row centred on the panel. */
    chips: { centerX: 654, y: 308, gap: 6, roomW: 80, trialW: 62 },
    /**
     * The coin at x - 16 and the number from x + 4. §21.2's table gives 656 for the number's
     * place; the reference's own numbers put x at 652 (its number starts at 656): we follow them.
     */
    reward: { x: 652, y: 346 },
    start: { x: 654, y: 398, w: 236 },
    message: { x: 654, y: 253 },
  },
} as const;

/**
 * Result screen (STYLE §18.2, base px, centres): the panel up from the lower edge, the ribbon on its
 * top, three stars fanned over their sockets, the zones line, the payout and the buttons. Where an
 * element moves when the offer or the "×2" is absent, it is spelled out in `*Alone` / `plain`.
 */
export const RESULT_SCREEN = {
  panel: { x: 180, y: 526, w: 344, h: 232, top: 410, left: 8, right: 352, radius: 18 },
  ribbon: { x: 180, y: 410, w: 250 },
  /** Stars on their sockets; `k` is the socket's scale, the star is `starScale` larger and 1 px higher. */
  stars: [
    { x: 116, y: 481, angle: -13, k: 1 },
    { x: 180, y: 467, angle: 0, k: 1.32 },
    { x: 244, y: 481, angle: 13, k: 1 },
  ],
  starScale: 1.12,
  starLift: 1,
  /** Rays sit 2 px above the star; the middle one is a little larger than its share of `k`. */
  rays: { lift: 2, scale: 0.78, scaleMiddle: 0.82 },
  zones: { x: 180, y: 524 },
  /** The plaque with the coin and the amount; with the offer it moves left. */
  payout: { x: 180, xWithOffer: 96, y: 553, w: 112, coinDx: -34, coinScale: 1.15, textDx: -16 },
  offer: { x: 264, y: 553, w: 150 },
  buttons: {
    /** Р7: 611 (was 607): 8 px under the offer button above it, with the streak line too (FEEL). */
    y: 611,
    next: { x: 262, w: 150, xPlain: 180, wPlain: 210 },
    double: { x: 98, w: 128 },
    /**
     * Р7: "Next order" with the smaller "Hub" beside it; with the ×2 the three share the row
     * (8 px between the targets, docs/FEEL.md).
     */
    pair: {
      next: { x: 196, w: 136, xPlain: 128, wPlain: 180 },
      hub: { x: 309, w: 74, xPlain: 274, wPlain: 96 },
      double: { x: 67, w: 106 },
    },
  },
  /**
   * Р7: the streak line. With it the zones line moves up to `zonesY`, the streak goes under it and
   * the payout plaque (and the offer beside it) down to `payoutY`, above the buttons.
   */
  streak: { x: 180, y: 529, zonesY: 516, payoutY: 555 },
  /** Р7: the parcel of every 3rd order lands over the room, its label comes above it. */
  gift: { x: 180, y: 318, scale: 1.5, labelY: 250, labelW: 220 },
  /** The coin counter is the hub's own (the same place), so the coins land where the hub shows them. */
  counter: HUB_SCREEN.coins,
  /** The room label over a wipe of a two-room order. */
  chip: { x: 180, y: 134, w: 150 },
  /** Confetti falls from this y over the room. */
  confettiY: 396,
} as const;

/**
 * Р8c: the room and the result in the landscape frame 800 × 450 (STYLE §21.4-§21.7,
 * prototypes/landscape.html, screens «Комната · уборка», «Комната · обстановка», «Итог»; base px,
 * centres). The room is drawn as in portrait, at scale 1; only where its focus point is shown moves.
 */
export const ROOM_LANDSCAPE_SCREEN = {
  frame: { width: 800, height: 450 },
  back: { x: 30, y: 29 },
  settings: { x: 778, y: 26, hit: 44 },
  roomTabs: { left: 58, gap: 8, y: 30, widthOn: 84, widthOff: 72 },
  /** The client's column (x 0-200): portrait, the bubble under it with its tail pointing up. */
  portrait: { x: 44, y: 94, scale: 0.62 },
  bubble: {
    x: 100,
    y: 190,
    w: 184,
    h: 80,
    tail: { x: 40, y: 146, angle: 180 },
    pad: 14,
    textW: 156,
  },
  /**
   * Where the camera's focus point is shown (§21.4: the room moved by `x - 180`, -52 against
   * portrait): x 400 while the room is cleaned, 365 once the tray is in, 230 for the result (§21.7).
   */
  anchor: { clean: { x: 400, y: 187 }, furnish: { x: 365, y: 187 }, result: { x: 230, y: 187 } },
  /**
   * The window the zoomed room is seen through: between the client's column and the tray's panel,
   * under the top bar. The camera's drag, pinch and wheel work here (not in §21, decided by Claude).
   */
  roomWindow: { left: 200, top: 48, right: 530, bottom: 450 },
  /** The tray's panel (`wish-bubble`, 9-slice): x 530-792, y 56-442. It slides in from the right. */
  tray: { x: 661, y: 249, w: 262, h: 386, slideX: 280 },
  /** Seven zone tabs in a column: step 52 = target 44 + gap 8, no scroll. */
  zoneTabs: { x: 586, w: 88, first: 92, step: 52 },
  /** Four cards 2 × 2 (§21.6): their centres; the window of the miniature is portrait's. */
  cards: {
    w: 66,
    centres: [
      { x: 673, y: 107 },
      { x: 747, y: 107 },
      { x: 673, y: 191 },
      { x: 747, y: 191 },
    ],
  },
  counter: { x: 710, y: 270, w: 72 },
  done: { x: 710, y: 380, w: 140 },
  cleanCounter: { x: 52, y: 258, w: 72 },
  /** The auto-clean button in the column's "+" slot, its caption to the right of it (§21.5). */
  autoClean: { x: 44, y: 352, label: { gap: 8, w: 118 } },
  hint: { x: 400, y: 432, h: 28, pad: 14, fingerScale: 0.85, depth: 500 },
  /** Notes (an ad not paid out, a save that failed): over the room, above the hint (decided by Claude). */
  note: { x: 400, y: 396 },
  /** STYLE §21.9: the settings panel is portrait's, every coordinate plus this. */
  settingsShift: { x: 220, y: -75 },
  /** The gift's choice (portrait panel centred on y 384): to the frame's middle (decided by Claude). */
  giftShift: { x: 220, y: -159 },
  /** §21.7: the result's panel is RESULT_SCREEN moved by this; the room stays left (anchor.result). */
  resultShift: { x: 440, y: -210 },
  resultPortrait: { x: 484, y: 94, scale: 0.62 },
  resultBubble: {
    x: 655,
    y: 92,
    w: 262,
    h: 60,
    tail: { x: 521, y: 93, angle: 90 },
    pad: 12,
    textW: 238,
  },
  /** The parcel of every 3rd order falls on the room (portrait's spot moved with the room: +50, -52). */
  gift: { x: 230, y: 266, scale: 1.5, labelY: 198, labelW: 220 },
  /** The room label over a wipe of a two-room order. */
  chip: { x: 230, y: 66, w: 150 },
} as const;

/** Where the room camera's focus point is shown: the middle of the room window. */
export const ROOM_ANCHOR = {
  x: (SCREEN.roomWindow.left + SCREEN.roomWindow.right) / 2,
  y: (SCREEN.roomWindow.top + SCREEN.roomWindow.bottom) / 2,
} as const;

/** Font of the game: Rubik from the build (`font.ts`, `assets/fonts/`); the system sans-serif if it fails. */
export const FONT_FAMILY = "Rubik, 'Segoe UI', Roboto, sans-serif";
export const INK = '#3a2f55';

/** The loading screen (also index.html's splash): its colour, and the fade out of it into the first scene. */
export const LOADING = { color: 0x6fa86a, rgb: [0x6f, 0xa8, 0x6a] as const, fadeMs: 300 };
