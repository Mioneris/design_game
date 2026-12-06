import type { Unsubscribe } from '../ports';

/** Numbers that are tuned by feel, not by balance: durations of tweens and the like (rule 13). */
export interface FeelValues {
  /** The pulsing ring round the active zone's item in the room (the tab already shows the zone). */
  readonly zoneHighlight: boolean;
  /** After the first pick in an empty zone, move on to the next empty one. */
  readonly autoAdvance: boolean;
  /** Pause before that move, so the player sees the item and the client's reaction. */
  readonly autoAdvanceDelayMs: number;
  /** How long the client's face keeps the reaction to a pick before it returns to the mood. */
  readonly reactHoldMs: number;
  /** Pop of the client's portrait on a pick. */
  readonly reactDurationMs: number;
  readonly reactScale: number;
  /** One beat of the zone highlight. */
  readonly highlightPulseMs: number;
  /**
   * The golden silhouette of an empty chosen zone (Р7): the first look of its tray, built from the
   * same parts, gold and see-through, shimmering between the two alphas over one period.
   */
  readonly zoneSilhouette: boolean;
  readonly silhouettePulseMs: number;
  readonly silhouetteAlphaMin: number;
  readonly silhouetteAlphaMax: number;
  /** A new item popping into the room. */
  readonly itemAppearMs: number;
  /** Full period of the lamp glow. */
  readonly glowPulseMs: number;
  /** Full period of the foliage and curtain sway. */
  readonly swayPeriodMs: number;
  /** Peak sway, degrees. */
  readonly swayAngle: number;
  /** Room camera scales (levels of the "+" / "-" buttons): overview, middle, at the zone. */
  readonly cameraOverviewScale: number;
  readonly cameraMidScale: number;
  readonly cameraZoneScale: number;
  /** The world point shown at the middle of the room window on the overview. */
  readonly cameraFocusX: number;
  readonly cameraFocusY: number;
  /** The camera travelling to a zone or a level. */
  readonly cameraTravelMs: number;
  /** The tray sliding up from below once the room is clean (it is hidden while it is being cleaned). */
  readonly trayRevealMs: number;
  /** The page around the frame: how often the frame's edges are read, and how long the page takes to move to a new colour. */
  readonly backdropSampleMs: number;
  readonly backdropFadeMs: number;
  /** Deceleration of the dragged room after the finger lets go: speed falls by e^-k per second. */
  readonly cameraFrictionPerSec: number;
  /** Pinch sensitivity: the scale follows the spread of the fingers to this power (1 = one to one). */
  readonly cameraPinchGain: number;
  /**
   * Р8c: one notch of the mouse wheel zooms the room camera by this share of scale (`(1 + step) ^
   * notches`), between the pinch's limits; a desktop's stand-in for the pinch.
   */
  readonly cameraWheelStep: number;
  /** The old room thinning a step with each finished task (Ф10.6.5). */
  readonly dirtFadeMs: number;
  /** How much of the old room that no task owns has faded by the time the last task is done, 0..1. */
  readonly dirtStepFade: number;
  /** The final wave when the room is clean: how long the rest of the old room takes to go, ms, and how many puffs of sparks cross the room. */
  readonly cleanWaveMs: number;
  readonly cleanWaveBursts: number;
  /** Trash: how far the delivery area reaches into the room from its silhouette, px. */
  readonly deliveryInset: number;
  /** Trash: a release faster than this (px/s) is a flick and delivers the piece. */
  readonly flickMinSpeed: number;
  /** Trash: flight of a delivered piece out of the room. */
  readonly flyMs: number;
  /** Trash: extra scale of a piece held over the delivery area. */
  readonly magnetScale: number;
  /** Trash: one beat of the delivery area's glow. */
  readonly deliveryPulseMs: number;
  /** Trash: pop on pick-up and settling on put-down. */
  readonly pickScale: number;
  readonly bounceMs: number;
  /** Stains: radius of the brush (base px) and the share of a stain that counts as clean. */
  readonly brushRadius: number;
  readonly stainThreshold: number;
  /** Tile: radius of the finger that breaks it, base px */
  readonly peelRadius: number;
  /** Wallpaper, floor and tile: share of a strip (zone) after which the rest goes by itself */
  readonly peelThreshold: number;
  /** Wallpaper: how tightly the sheet follows the finger, Hz */
  readonly peelFollowHz: number;
  /** Wallpaper: radius of the roll at the start, base px */
  readonly peelCurlRadius: number;
  /** Wallpaper: how high the torn part rises (the depth of the sheet) */
  readonly peelLift: number;
  /** Wallpaper: the flight of a torn sheet, ms, and the gravity pulling it down, px/s2 */
  readonly peelFallMs: number;
  readonly peelFallGravity: number;
  /** Drawn effects of the cleaning (Ф10.7b): the shake of a zone and the pulse of its scale on a break. */
  readonly fxShakePx: number;
  readonly fxPulse: number;
  readonly fxPulseMs: number;
  /** Shards a broken tile throws (at most 4) and the share of tiles that also give a puff of dust. */
  readonly fxTileShards: number;
  readonly fxPuffShare: number;
  /** What may be in the air at once, and how many puffs, pops and glints may begin in one frame. */
  readonly fxMaxBits: number;
  readonly fxMaxClouds: number;
  readonly fxCloudsPerFrame: number;
  /** Old furniture: scale of a piece held by the finger (it is big, so it shrinks a little) */
  readonly furniturePickScale: number;
  /** Sparks of a delivered piece or a cleaned stain. */
  readonly sparkCount: number;
  /** Hub: the zoom into the window of the order and out of it. */
  readonly hubZoomScale: number;
  readonly hubZoomMs: number;
  /** Share of the zoom after which the veil of the window's colour starts to cover the screen. */
  readonly hubVeilFrom: number;
  /** The veil fading when a scene is entered from the window (room or hub). */
  readonly hubVeilMs: number;
  /** The first launch: how long the house stays in view before the flight to the room. */
  readonly hubIntroHoldMs: number;
  /** The hub's own UI fading in or out around a zoom. */
  readonly hubUiFadeMs: number;
  /** The camera sliding from a finished house to the next one. */
  readonly hubPanMs: number;
  /** Pause on the finished house (its new window) before the street moves on. */
  readonly hubFinishedHoldMs: number;
  /** Between the rooms of an order: the pause at the house while the closed room's window changes */
  readonly roomFlightHoldMs: number;
  /** Between the rooms of an order: the camera riding from the house into the next room's window */
  readonly roomFlightRideMs: number;
  /** Clouds drift, px/s. */
  readonly hubCloudSpeed: number;
  /** Life of a puff of chimney smoke. */
  readonly hubSmokeMs: number;
  /** How far the order badge hops, px. */
  readonly hubMarkBounce: number;
  /** Result: the curtain wiping the finished room in, one star's beat, a coin's flight, the UI fading. */
  readonly resultCurtainMs: number;
  readonly resultStarMs: number;
  readonly resultCoinMs: number;
  readonly resultFadeMs: number;
  /** Result of a two-room order: the veil that hides the swap from one room's picture to the next. */
  readonly resultSwapMs: number;
  /** The panel sliding up and the coin counter appearing. */
  readonly resultPanelMs: number;
  /** The title ribbon dropping in: its start and its bounce. */
  readonly resultRibbonDelayMs: number;
  readonly resultRibbonMs: number;
  /** The bubble changing the wish for the client's reply: start and cross-fade. */
  readonly resultBubbleDelayMs: number;
  readonly resultBubbleMs: number;
  /** Stars: when the first one comes, an unlit star's beat (the lit one is `resultStarMs`), the overshoot of a lit one and its wobble in degrees. */
  readonly resultStarsAtMs: number;
  readonly resultEmptyStarMs: number;
  readonly resultStarPop: number;
  readonly resultStarWobbleDeg: number;
  /** The portrait hopping on each lit star. */
  readonly resultHopPx: number;
  readonly resultHopMs: number;
  /** Lit star effects: the ring, the four sparks and the rays fading in. */
  readonly resultRingMs: number;
  readonly resultSparkMs: number;
  readonly resultRaysMs: number;
  /** Confetti of three stars: how many pieces, one piece's fall, the spread of their starts. */
  readonly resultConfettiCount: number;
  readonly resultConfettiMs: number;
  readonly resultConfettiSpreadMs: number;
  /** After the last star: the plaque, the fade of the zones line and the buttons rising, the delays of the "×2" and the offer. */
  readonly resultPlaqueMs: number;
  readonly resultInfoMs: number;
  readonly resultZonesDelayMs: number;
  readonly resultDoubleDelayMs: number;
  readonly resultOfferDelayMs: number;
  /** Coins: the gap between two flying ones and the most that fly. */
  readonly resultCoinStepMs: number;
  readonly resultMaxCoins: number;
  /** Rest: when it begins, the "×2" beat period and size, the sway of the rays, the glint period of the stars. */
  readonly resultIdleDelayMs: number;
  readonly resultPulsePeriodMs: number;
  readonly resultPulseScale: number;
  readonly resultRaysSwayDeg: number;
  readonly resultRaysSwayMs: number;
  readonly resultGlintPeriodMs: number;
  /** Two-room order: the room label on a wipe fading in and out. */
  readonly resultChipMs: number;
  /** Tutorial finger: the wait before it shows, the quiet after a touch before it returns, one demo loop. */
  readonly tutorialDelayMs: number;
  readonly tutorialIdleMs: number;
  readonly tutorialTapMs: number;
  /** Between the rooms of an order: free the closed room's atlases during the flight (one room in memory). */
  /** A new item in an order arrives as a parcel that opens by itself (off: it stands at once). */
  readonly parcelsInOrder: boolean;
  /** A purchase in the catalog arrives as a parcel (off: bought at once). */
  readonly parcelsInCatalog: boolean;
  /** The parcel falling from above to the floor, ms. */
  readonly parcelFallMs: number;
  /** Height the parcel falls from, base px. */
  readonly parcelFallHeight: number;
  /** Height of the one bounce after the impact, base px. */
  readonly parcelBounceHeight: number;
  /** Duration of that bounce, ms. */
  readonly parcelBounceMs: number;
  /** A parcel opened by a tap (catalog, gold gift): the whole opening of a box, long box or crate, ms (0.3-0.5 s, docs/FEEL.md). */
  readonly parcelOpenMs: number;
  /** In an order the parcel opens by itself at the impact and the opening takes this long, ms (0.3-0.5 s, docs/FEEL.md). */
  readonly parcelAutoOpenMs: number;
  /** A popped bubble's flash, ms (0.1-0.25 s, docs/FEEL.md). */
  readonly parcelPopMs: number;
  /** Bubble wrap: the tear: from the last pop (or the impact, in an order) the scraps fly and fade, ms (0.3-0.5 s, docs/FEEL.md). */
  readonly parcelBubbleOpenMs: number;
  /** Catalog: the unpacked item riding into its row, ms. */
  readonly parcelStowMs: number;
  /** The gift of a new world theme is opened by pulling its ribbon (off: it opens by itself). */
  readonly themeGiftGesture: boolean;
  /** The theme gift's ribbon: how far it is pulled to open the gift, base px. */
  readonly themeGiftRibbonPull: number;
  /** The choice of three over the room: how long it takes to come up, ms. */
  readonly giftSheetMs: number;
  /** Bursts of sparks when the golden parcel opens. */
  readonly giftSparkBursts: number;
  /** The card turning into a gift: how long its jump takes, ms. */
  readonly giftRevealMs: number;
  /** The card turning into a gift: how high it hops, px. */
  readonly giftHopHeight: number;
  /** The glow around a gift card: one pulse, ms. */
  readonly giftGlowMs: number;
  /** Bursts of sparks over the card when it turns into a gift. */
  readonly giftRevealBursts: number;
  /** A floor or a wall of a gift: the new pattern fades in over the old one this long, ms. */
  readonly surfaceSwapMs: number;
  /** The note about an ad that was closed, failed or was not there stays this long, ms. */
  readonly adNoticeMs: number;
  /** Auto-clean button: how long the room has been cleaned by hand before it shows, ms. */
  readonly autoCleanShowMs: number;
  /** Auto-clean button: its pop-in, ms. */
  readonly autoCleanPopMs: number;
  /** Auto-clean button: period of the resting pulse (one ring each time), ms. */
  readonly autoCleanPulseMs: number;
  /** The final wave after the auto-clean ad: how long the old room takes to go, ms. */
  readonly autoCleanWaveMs: number;
  /** A finished house: how long its banner stays before the street moves on, ms. */
  readonly houseBannerMs: number;
  /** theme decor: cloud drift period, ms. */
  readonly themeDriftMs: number;
  /** theme decor: cloud drift range, px. */
  readonly themeDriftPx: number;
  /** theme decor: star twinkle period, ms. */
  readonly themeTwinkleMs: number;
  /** theme decor: sun pulse period, ms. */
  readonly themePulseMs: number;
  /** theme decor: sun pulse, share. */
  readonly themePulseShare: number;
  /** theme decor: bat flight period, ms. */
  readonly themeBatMs: number;
  /** theme decor: bat flight range, px. */
  readonly themeBatPx: number;
  /** theme decor: ghost float period, ms. */
  readonly themeGhostMs: number;
  /** theme decor: hop period, ms. */
  readonly themeHopMs: number;
  /** theme decor: hop height, px. */
  readonly themeHopPx: number;
  /** theme decor: lollipop sway period, ms. */
  readonly themeSwayMs: number;
  /** theme decor: lollipop sway angle, deg. */
  readonly themeSwayDeg: number;
  /** theme decor: heart float period, ms. */
  readonly themeFloatMs: number;
  /** theme decor: heart float height, px. */
  readonly themeFloatPx: number;
  /** theme decor: meteor period, ms. */
  readonly themeMeteorMs: number;
  /** theme decor: snowflake fall, ms. */
  readonly themeFlakeMs: number;
  /** theme decor: petal fall, ms. */
  readonly themePetalMs: number;
  /** theme gift: lid flight, ms. */
  readonly themeLidFlyMs: number;
  /** theme gift: light ring spreads, ms. */
  readonly themeWaveMs: number;
  /** theme switch: light ring, ms. */
  readonly themeSwitchMs: number;
  /** theme gift: spark bursts. */
  readonly themeSparkBursts: number;
  readonly unloadClosedRoom: boolean;
  /** Dev: show the "before" snapshot over the room window. */
  readonly snapshotPreview: boolean;
}

/**
 * The highest camera scale a slider can set. The art pipeline rasterises room atlases at
 * 2 x this (rounded up), so raising it needs a new atlas scale (tools/build-art/config.mjs).
 */
export const CAMERA_SCALE_CAP = 2;

export type FeelKey = keyof FeelValues;
export type NumericFeelKey = { [K in FeelKey]: FeelValues[K] extends number ? K : never }[FeelKey];

export interface FeelRange {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** Slider ranges of the dev panel (T17); the single list of what can be tuned. */
export const FEEL_RANGES: Readonly<Record<NumericFeelKey, FeelRange>> = {
  autoAdvanceDelayMs: { label: 'auto-advance delay, ms', min: 0, max: 2000, step: 50 },
  reactHoldMs: { label: 'client reaction hold, ms', min: 200, max: 5000, step: 100 },
  reactDurationMs: { label: 'portrait pop, ms', min: 60, max: 1000, step: 20 },
  reactScale: { label: 'portrait pop scale', min: 1, max: 1.5, step: 0.01 },
  highlightPulseMs: { label: 'zone highlight beat, ms', min: 200, max: 2000, step: 50 },
  silhouettePulseMs: { label: 'zone silhouette shimmer, ms', min: 600, max: 6000, step: 100 },
  silhouetteAlphaMin: { label: 'zone silhouette alpha, low', min: 0, max: 1, step: 0.05 },
  silhouetteAlphaMax: { label: 'zone silhouette alpha, high', min: 0, max: 1, step: 0.05 },
  itemAppearMs: { label: 'item appear, ms', min: 0, max: 800, step: 20 },
  glowPulseMs: { label: 'lamp glow period, ms', min: 800, max: 8000, step: 100 },
  swayPeriodMs: { label: 'sway period, ms', min: 1500, max: 10000, step: 100 },
  swayAngle: { label: 'sway angle, deg', min: 0, max: 4, step: 0.1 },
  cameraOverviewScale: {
    label: 'camera overview scale',
    min: 1,
    max: CAMERA_SCALE_CAP,
    step: 0.01,
  },
  cameraMidScale: { label: 'camera middle scale', min: 1, max: CAMERA_SCALE_CAP, step: 0.01 },
  cameraZoneScale: { label: 'camera at-zone scale', min: 1, max: CAMERA_SCALE_CAP, step: 0.01 },
  cameraFocusX: { label: 'camera focus x', min: 100, max: 260, step: 1 },
  cameraFocusY: { label: 'camera focus y', min: 200, max: 380, step: 1 },
  cameraTravelMs: { label: 'camera travel, ms', min: 0, max: 1500, step: 50 },
  trayRevealMs: { label: 'tray slides up when clean, ms', min: 0, max: 800, step: 10 },
  backdropSampleMs: {
    label: 'page colour: read the frame every, ms',
    min: 100,
    max: 1000,
    step: 50,
  },
  backdropFadeMs: { label: 'page colour: fade, ms', min: 0, max: 800, step: 10 },
  cameraFrictionPerSec: { label: 'camera drag friction, 1/s', min: 1, max: 20, step: 0.5 },
  cameraPinchGain: { label: 'camera pinch gain', min: 0.5, max: 2, step: 0.05 },
  cameraWheelStep: {
    label: 'camera wheel step (scale per notch)',
    min: 0.05,
    max: 0.4,
    step: 0.01,
  },
  dirtFadeMs: { label: 'dirty layer step fade, ms', min: 0, max: 1500, step: 50 },
  dirtStepFade: { label: 'dirty layer faded by the last task', min: 0, max: 1, step: 0.05 },
  cleanWaveMs: { label: 'clean wave, ms', min: 200, max: 3000, step: 100 },
  cleanWaveBursts: { label: 'clean wave sparks, bursts', min: 0, max: 30, step: 1 },
  deliveryInset: { label: 'delivery area inset, px', min: 0, max: 40, step: 1 },
  flickMinSpeed: { label: 'flick min speed, px/s', min: 300, max: 3000, step: 50 },
  flyMs: { label: 'delivered flight, ms', min: 100, max: 1000, step: 20 },
  magnetScale: { label: 'magnet scale over area', min: 1, max: 1.4, step: 0.01 },
  deliveryPulseMs: { label: 'delivery glow beat, ms', min: 300, max: 2500, step: 50 },
  pickScale: { label: 'pick-up pop scale', min: 1, max: 1.4, step: 0.01 },
  bounceMs: { label: 'pick/put bounce, ms', min: 60, max: 600, step: 20 },
  brushRadius: { label: 'brush radius, px', min: 4, max: 30, step: 1 },
  stainThreshold: { label: 'stain clean threshold', min: 0.5, max: 1, step: 0.01 },
  peelRadius: { label: 'tile break finger radius, px', min: 6, max: 40, step: 1 },
  peelThreshold: { label: 'peel strip threshold', min: 0.5, max: 1, step: 0.01 },
  peelFollowHz: { label: 'peel follow, Hz', min: 2, max: 20, step: 0.5 },
  peelCurlRadius: { label: 'peel roll radius, px', min: 4, max: 24, step: 1 },
  peelLift: { label: 'peel depth (lift)', min: 0, max: 1.5, step: 0.05 },
  peelFallMs: { label: 'peel flight, ms', min: 300, max: 1500, step: 50 },
  peelFallGravity: { label: 'peel gravity, px/s2', min: 800, max: 4000, step: 100 },
  fxShakePx: { label: 'fx shake of a zone, px', min: 0, max: 3, step: 0.1 },
  fxPulse: { label: 'fx pulse of a zone on a break, scale', min: 0, max: 0.08, step: 0.005 },
  fxPulseMs: { label: 'fx pulse, ms', min: 60, max: 400, step: 10 },
  fxTileShards: { label: 'fx shards per tile', min: 1, max: 4, step: 1 },
  fxPuffShare: { label: 'fx share of tiles with a puff', min: 0, max: 1, step: 0.05 },
  fxMaxBits: { label: 'fx pieces in the air at once', min: 8, max: 80, step: 2 },
  fxMaxClouds: { label: 'fx puffs, pops, glints at once', min: 2, max: 24, step: 1 },
  fxCloudsPerFrame: { label: 'fx new puffs per frame', min: 1, max: 6, step: 1 },
  furniturePickScale: { label: 'furniture held scale', min: 0.5, max: 1.3, step: 0.01 },
  sparkCount: { label: 'sparks per burst', min: 0, max: 40, step: 1 },
  hubZoomScale: { label: 'hub zoom to window, x', min: 1.5, max: 4, step: 0.1 },
  hubZoomMs: { label: 'hub zoom, ms', min: 200, max: 2500, step: 50 },
  hubVeilFrom: { label: 'hub veil starts at, share', min: 0, max: 1, step: 0.05 },
  hubVeilMs: { label: 'veil fade on entering, ms', min: 100, max: 1500, step: 50 },
  hubIntroHoldMs: { label: 'first launch: house in view, ms', min: 0, max: 3000, step: 100 },
  hubUiFadeMs: { label: 'hub ui fade, ms', min: 0, max: 800, step: 50 },
  hubPanMs: { label: 'street pan, ms', min: 200, max: 3000, step: 100 },
  hubFinishedHoldMs: { label: 'finished house hold, ms', min: 0, max: 3000, step: 100 },
  roomFlightHoldMs: { label: 'room flight: window change hold, ms', min: 0, max: 2000, step: 50 },
  roomFlightRideMs: {
    label: 'room flight: ride into next window, ms',
    min: 300,
    max: 2500,
    step: 50,
  },
  hubCloudSpeed: { label: 'cloud drift, px/s', min: 0, max: 30, step: 1 },
  hubSmokeMs: { label: 'chimney smoke life, ms', min: 800, max: 6000, step: 100 },
  hubMarkBounce: { label: 'order badge hop, px', min: 0, max: 8, step: 0.5 },
  resultCurtainMs: { label: 'result curtain, ms', min: 300, max: 4000, step: 100 },
  resultStarMs: { label: 'result star beat, ms', min: 100, max: 1000, step: 20 },
  resultCoinMs: { label: 'result coin flight, ms', min: 200, max: 1500, step: 50 },
  resultFadeMs: { label: 'result ui fade, ms', min: 0, max: 800, step: 50 },
  resultSwapMs: { label: 'result room swap veil, ms', min: 100, max: 1200, step: 50 },
  resultPanelMs: { label: 'result: panel slides in, ms', min: 100, max: 600, step: 10 },
  resultRibbonDelayMs: { label: 'result: ribbon starts after, ms', min: 0, max: 400, step: 10 },
  resultRibbonMs: { label: 'result: ribbon drop, ms', min: 150, max: 700, step: 10 },
  resultBubbleDelayMs: {
    label: 'result: bubble swaps wish for reply after, ms',
    min: 0,
    max: 500,
    step: 10,
  },
  resultBubbleMs: { label: 'result: bubble cross-fade, ms', min: 100, max: 500, step: 10 },
  resultStarsAtMs: { label: 'result: first star at, ms', min: 0, max: 800, step: 10 },
  resultEmptyStarMs: { label: 'result: unlit star beat, ms', min: 100, max: 500, step: 10 },
  resultStarPop: { label: 'result: lit star overshoot', min: 1, max: 3, step: 0.1 },
  resultStarWobbleDeg: { label: 'result: lit star wobble, deg', min: 0, max: 12, step: 0.5 },
  resultHopPx: { label: 'result: portrait hop on a star, px', min: 0, max: 16, step: 1 },
  resultHopMs: { label: 'result: portrait hop, ms', min: 100, max: 600, step: 20 },
  resultRingMs: { label: 'result: star ring, ms', min: 150, max: 700, step: 10 },
  resultSparkMs: { label: 'result: star sparks, ms', min: 150, max: 700, step: 10 },
  resultRaysMs: { label: 'result: star rays fade-in, ms', min: 100, max: 600, step: 10 },
  resultConfettiCount: { label: 'result: confetti (3 stars), pieces', min: 0, max: 60, step: 1 },
  resultConfettiMs: { label: 'result: confetti fall, ms', min: 400, max: 1500, step: 50 },
  resultConfettiSpreadMs: {
    label: 'result: confetti start spread, ms',
    min: 0,
    max: 800,
    step: 20,
  },
  resultPlaqueMs: { label: 'result: payout plaque, ms', min: 100, max: 600, step: 10 },
  resultInfoMs: { label: 'result: zones line and buttons fade, ms', min: 100, max: 600, step: 10 },
  resultZonesDelayMs: { label: 'result: zones line delay, ms', min: 0, max: 300, step: 10 },
  resultDoubleDelayMs: { label: 'result: "×2" delay, ms', min: 0, max: 300, step: 10 },
  resultOfferDelayMs: { label: 'result: offer delay, ms', min: 0, max: 300, step: 10 },
  resultCoinStepMs: { label: 'result: gap between coins, ms', min: 20, max: 200, step: 5 },
  resultMaxCoins: { label: 'result: most coins flying', min: 1, max: 30, step: 1 },
  resultIdleDelayMs: {
    label: 'result: rest begins after buttons, ms',
    min: 0,
    max: 3000,
    step: 100,
  },
  resultPulsePeriodMs: { label: 'result: "×2" beat period, ms', min: 1500, max: 8000, step: 100 },
  resultPulseScale: { label: 'result: "×2" beat scale', min: 1, max: 1.15, step: 0.01 },
  resultRaysSwayDeg: { label: 'result: rays sway, deg', min: 0, max: 5, step: 0.5 },
  resultRaysSwayMs: { label: 'result: rays sway period, ms', min: 2000, max: 20000, step: 100 },
  resultGlintPeriodMs: { label: 'result: star glint period, ms', min: 1500, max: 8000, step: 100 },
  resultChipMs: { label: 'result: room label fade, ms', min: 100, max: 500, step: 10 },
  parcelFallMs: { label: 'parcel fall, ms', min: 300, max: 1500, step: 50 },
  parcelFallHeight: { label: 'parcel fall height, px', min: 40, max: 300, step: 5 },
  parcelBounceHeight: { label: 'parcel bounce height, px', min: 0, max: 40, step: 1 },
  parcelBounceMs: { label: 'parcel bounce, ms', min: 100, max: 600, step: 20 },
  parcelOpenMs: { label: 'parcel open (tap), ms', min: 100, max: 800, step: 20 },
  parcelPopMs: { label: 'bubble pop flash, ms', min: 40, max: 400, step: 10 },
  parcelBubbleOpenMs: { label: 'bubble wrap settling, ms', min: 100, max: 1000, step: 10 },
  parcelAutoOpenMs: {
    label: 'order parcel: opening from the impact, ms',
    min: 100,
    max: 1500,
    step: 50,
  },
  themeGiftRibbonPull: { label: 'theme gift: ribbon pull, px', min: 10, max: 120, step: 2 },
  parcelStowMs: { label: 'parcel into catalog, ms', min: 100, max: 1200, step: 20 },
  giftSheetMs: { label: 'gift: choice comes up, ms', min: 0, max: 800, step: 20 },
  giftSparkBursts: { label: 'gift: spark bursts on opening', min: 1, max: 6, step: 1 },
  giftRevealMs: { label: 'gift card: jump, ms', min: 100, max: 1500, step: 20 },
  giftHopHeight: { label: 'gift card: hop height, px', min: 0, max: 40, step: 1 },
  giftGlowMs: { label: 'gift card: glow pulse, ms', min: 200, max: 2000, step: 50 },
  giftRevealBursts: { label: 'gift card: spark bursts', min: 0, max: 6, step: 1 },
  surfaceSwapMs: { label: 'floor/wall gift: pattern fade-in, ms', min: 0, max: 1200, step: 20 },
  adNoticeMs: { label: 'ad note stays, ms', min: 500, max: 5000, step: 100 },
  autoCleanShowMs: { label: 'auto-clean button shows after, ms', min: 0, max: 60000, step: 1000 },
  autoCleanPopMs: { label: 'auto-clean button pop-in, ms', min: 0, max: 600, step: 20 },
  autoCleanPulseMs: {
    label: 'auto-clean button pulse period, ms',
    min: 2000,
    max: 20000,
    step: 500,
  },
  autoCleanWaveMs: { label: 'auto-clean wave, ms', min: 200, max: 3000, step: 100 },
  houseBannerMs: { label: 'house done: banner stays, ms', min: 400, max: 4000, step: 100 },
  themeDriftMs: { label: 'theme decor: cloud drift period, ms', min: 4000, max: 40000, step: 500 },
  themeDriftPx: { label: 'theme decor: cloud drift range, px', min: 0, max: 40, step: 1 },
  themeTwinkleMs: { label: 'theme decor: star twinkle period, ms', min: 500, max: 8000, step: 100 },
  themePulseMs: { label: 'theme decor: sun pulse period, ms', min: 1000, max: 10000, step: 100 },
  themePulseShare: { label: 'theme decor: sun pulse, share', min: 0, max: 0.2, step: 0.01 },
  themeBatMs: { label: 'theme decor: bat flight period, ms', min: 2000, max: 20000, step: 500 },
  themeBatPx: { label: 'theme decor: bat flight range, px', min: 0, max: 150, step: 100 },
  themeGhostMs: { label: 'theme decor: ghost float period, ms', min: 1000, max: 10000, step: 100 },
  themeHopMs: { label: 'theme decor: hop period, ms', min: 800, max: 8000, step: 100 },
  themeHopPx: { label: 'theme decor: hop height, px', min: 0, max: 20, step: 1 },
  themeSwayMs: { label: 'theme decor: lollipop sway period, ms', min: 1000, max: 10000, step: 100 },
  themeSwayDeg: { label: 'theme decor: lollipop sway angle, deg', min: 0, max: 15, step: 1 },
  themeFloatMs: { label: 'theme decor: heart float period, ms', min: 1000, max: 10000, step: 100 },
  themeFloatPx: { label: 'theme decor: heart float height, px', min: 0, max: 40, step: 1 },
  themeMeteorMs: { label: 'theme decor: meteor period, ms', min: 2000, max: 20000, step: 500 },
  themeFlakeMs: { label: 'theme decor: snowflake fall, ms', min: 3000, max: 30000, step: 500 },
  themePetalMs: { label: 'theme decor: petal fall, ms', min: 3000, max: 30000, step: 500 },
  themeLidFlyMs: { label: 'theme gift: lid flight, ms', min: 100, max: 1500, step: 100 },
  themeWaveMs: { label: 'theme gift: light ring spreads, ms', min: 300, max: 3000, step: 100 },
  themeSwitchMs: { label: 'theme switch: light ring, ms', min: 300, max: 2000, step: 100 },
  themeSparkBursts: { label: 'theme gift: spark bursts', min: 0, max: 10, step: 1 },
  tutorialDelayMs: { label: 'tutorial: finger shows after, ms', min: 0, max: 5000, step: 100 },
  tutorialIdleMs: {
    label: 'tutorial: finger returns after idle, ms',
    min: 500,
    max: 8000,
    step: 100,
  },
  tutorialTapMs: { label: 'tutorial: one demo loop, ms', min: 600, max: 3000, step: 50 },
};

type Listener = (key: FeelKey) => void;

/** Live feel values: the scene reads them, the dev panel changes them, listeners follow. */
export class FeelSettings {
  private values: FeelValues;
  private readonly listeners = new Set<Listener>();

  constructor(defaults: FeelValues) {
    this.values = { ...defaults };
  }

  get<K extends FeelKey>(key: K): FeelValues[K] {
    return this.values[key];
  }

  /** Numbers are clamped to the slider range. */
  set<K extends FeelKey>(key: K, value: FeelValues[K]): void {
    const next = typeof value === 'number' ? clampTo(key as NumericFeelKey, value) : value;
    if (this.values[key] === next) return;
    this.values = { ...this.values, [key]: next };
    this.listeners.forEach((listener) => listener(key));
  }

  subscribe(listener: Listener): Unsubscribe {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

function clampTo(key: NumericFeelKey, value: number): number {
  const { min, max } = FEEL_RANGES[key];
  return Math.min(max, Math.max(min, value));
}
