// T4: validates src/content/*.json — shapes (zod, tools only) and cross-file references.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as z from 'zod';
import { AUDIO_SRC_DIR, sourceOf } from './build-audio.mjs';

const CONTENT_DIR = 'src/content';
const ART_DIR = 'art';

/** Recipes per style and zone (TZ «Разнообразие мебели»): A and B; premium: pa and pb. */
const RECIPES_PER_STYLE = 2;
const PREMIUM_RECIPES_PER_STYLE = 2;
/** Emotions a portrait has eyes, brows and a mouth for (STYLE §12, `Emotion` in src/domain/ids.ts). */
const EMOTIONS = ['neutral', 'happy', 'doubtful', 'delighted', 'unhappy'];
const ID = z.string().regex(/^[a-z][a-z0-9_]*$/, 'lowercase snake_case id');
const SLASH_ID = z
  .string()
  .regex(/^[a-z][a-z0-9_]*(\/[a-z][a-z0-9_]*)*$/, 'id like room/zone_style');
/** Asset id of a part: kebab-case file name from art/src (STYLE §13.1). */
const PART_NAME = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/, 'kebab-case part name');
/** Asset id in art/src/hub: kebab-case file name, one word allowed (`lot`, `sky`). */
const PART_ID = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'kebab-case asset id');

const DECOR_MOVE = z.enum([
  'drift',
  'twinkle',
  'pulse',
  'bat',
  'ghost',
  'float',
  'hop',
  'bob',
  'sway',
  'meteor',
  'flake',
  'petal',
]);
const DECOR_SPOT = z.strictObject({
  asset: PART_ID,
  x: z.number(),
  y: z.number(),
  scale: z.number(),
  move: DECOR_MOVE.optional(),
  k: z.number().min(0.1).optional(),
});

const UINT32 = z.number().int().min(0).max(0xffffffff);
const TODO = z.string().optional();
const PARCEL_KIND = z.enum(['box', 'long', 'crate', 'bubble']);
/** How far from an old piece of furniture a dirt spot has to stay, in cells (it must not hide behind it). */
const DIRT_MARGIN = 0.3;

const range = z.strictObject({ min: z.number().int().min(0), max: z.number().int().min(0) });

/** The parts of a house that have forms (STYLE §14.3): the keys of a house shape. */
const HOUSE_PARTS = ['body', 'roof', 'windows', 'door', 'porch', 'fence', 'chimney'];
const houseShape = z.strictObject(Object.fromEntries(HOUSE_PARTS.map((part) => [part, ID])));

const schemas = {
  styles: z.array(z.strictObject({ id: ID, defaultUnlocked: z.boolean() })),
  rooms: z.array(
    z.strictObject({
      id: ID,
      zones: z
        .array(
          z.strictObject({
            id: ID,
            shared: z.boolean(),
            /** The item lights up: the game draws a glow from the attachment points of its parts. */
            glow: z.boolean().optional(),
            slots: z
              .array(
                z.strictObject({
                  id: ID,
                  optional: z.boolean().optional(),
                  passes: z.array(ID).min(2).optional(),
                }),
              )
              .min(1),
          }),
        )
        .min(1),
      grid: z.strictObject({ width: z.number().int().min(1), height: z.number().int().min(1) }),
      dirtSpots: z.array(
        z.strictObject({
          u: z.number().min(0),
          v: z.number().min(0),
          kinds: z.array(z.enum(['trash', 'stain'])).min(1),
        }),
      ),
      tiled: z.boolean(),
      dirtCounts: z.strictObject({ trash: range, stain: range }),
      removals: z.strictObject({
        furniture: z.array(
          z.strictObject({ id: z.string().min(1), u: z.number().min(0), v: z.number().min(0) }),
        ),
        wallPlanes: z.array(z.enum(['L', 'R'])),
        wallpaperCount: range,
      }),
    }),
  ),
  recipes: z.array(
    z.strictObject({
      id: SLASH_ID,
      roomTypeId: ID,
      zoneId: ID,
      parts: z.record(ID, PART_NAME),
      /** Further forms of a slot (STYLE §13.9); the order picks one of the slot's forms by its seed. */
      altForms: z.record(ID, z.array(PART_NAME).min(1)).optional(),
    }),
  ),
  /**
   * A standard entry is one variant: `palette` is its style, `recipeIds` are the recipes A and B.
   * A premium entry is a set of looks: `recipeIds` (pa, pb) times `palettes`, expanded at load.
   */
  variants: z.array(
    z.strictObject({
      id: SLASH_ID,
      recipeIds: z.array(SLASH_ID).min(1),
      styleId: ID,
      zoneId: ID,
      roomTypeId: ID,
      palette: ID.optional(),
      palettes: z
        .array(z.string().regex(/^premium-[a-z]+$/))
        .min(1)
        .optional(),
      tier: z.enum(['standard', 'premium']),
    }),
  ),
  appearance: z.strictObject({
    todo: TODO,
    slotChance: z.number().min(0).max(1),
    ownShare: z.number().min(0).max(1),
    skins: z.array(ID).min(1),
    hairs: z.array(ID).min(1),
    hairColors: z.array(ID).min(1),
    outfits: z.array(ID).min(1),
    slots: z.array(ID).min(1),
    accessories: z.array(z.strictObject({ id: ID, slot: ID, ownBy: z.array(ID) })).min(1),
    nameKeys: z.array(z.string().min(1)).min(1),
    facialNameKeys: z.array(z.string().min(1)),
  }),
  clients: z.array(
    z.strictObject({
      id: ID,
      nameKey: z.string().min(1),
      portrait: z.strictObject({
        skin: ID,
        hair: ID,
        hairColor: ID,
        outfit: ID,
        accessories: z.array(ID),
      }),
      favoriteStyleId: ID,
      secondaryStyleId: ID,
    }),
  ),
  orderTemplates: z.array(
    z.strictObject({
      id: ID,
      roomTypeIds: z.array(ID).min(1).max(2),
      baseReward: range,
      weight: z.number().positive(),
    }),
  ),
  manualOrders: z.array(
    z.strictObject({
      id: ID,
      clientId: ID,
      roomTypeIds: z.array(ID).min(1).max(2),
      wishStyleId: ID,
      wishKey: z.string().min(1).optional(),
      basePayout: z.number().int().min(1),
      seed: UINT32,
      // Р6a: a fixed set of cleaning instead of the seed's part of the pool; Р7: no furniture, and
      // fixed counts of trash and stains (the first order).
      cleaning: z
        .strictObject({
          furniture: z.enum(['all', 'none']),
          wallpaper: z.array(z.enum(['L', 'R'])).max(2),
          floor: z.boolean(),
          trash: z.number().int().min(0).optional(),
          stain: z.number().int().min(0).optional(),
        })
        .optional(),
      // Р7: zones that stand furnished in the client's style and are not scored.
      presetZones: z.array(ID).optional(),
    }),
  ),
  houses: z
    .array(
      z.strictObject({
        id: ID,
        facadePalette: ID,
        shape: houseShape,
        slots: z.array(z.strictObject({ id: SLASH_ID, roomTypeId: ID })).min(1),
      }),
    )
    .min(1),
  /** How the houses after the written ones are made (STYLE §14.6). */
  houseGenerator: z.strictObject({
    todo: TODO,
    forms: z.strictObject(
      Object.fromEntries(HOUSE_PARTS.map((part) => [part, z.array(ID).min(1)])),
    ),
    palettes: z.array(ID).min(1),
    roomTypes: z.array(ID).min(1),
    minRooms: z.number().int().min(1),
    maxRooms: z.number().int().min(1),
  }),
  hub: z.strictObject({
    todo: TODO,
    origin: z.strictObject({ x: z.number(), y: z.number() }),
    fieldColor: z.string().regex(/^#[0-9a-f]{6}$/i),
    veilColor: z.string().regex(/^#[0-9a-f]{6}$/i),
    background: z.array(PART_ID).min(1),
    clouds: z.array(z.strictObject({ asset: PART_ID, x: z.number(), y: z.number() })),
    lot: PART_ID,
    house: z.strictObject({
      windowSlots: z.number().int().min(1),
      flowers: PART_ID,
      flowerPoints: z.array(z.string().min(1)).min(1),
    }),
    scenery: z.array(z.strictObject({ asset: PART_ID, u: z.number(), v: z.number() })),
    smoke: z.strictObject({
      asset: PART_ID,
      puffs: z.array(z.strictObject({ dx: z.number(), dy: z.number(), scale: z.number().min(0) })),
    }),
    butterflies: z.strictObject({
      asset: PART_ID,
      spots: z.array(z.strictObject({ x: z.number(), y: z.number() })),
    }),
    mark: z.strictObject({ asset: PART_ID, dx: z.number(), dy: z.number() }),
  }),
  /** Р8: the mode by the window's shape, the landscape frame and the screens ready in landscape. */
  layout: z.strictObject({
    todo: TODO,
    mode: z.strictObject({
      /** Landscape from this width / height up: a tablet in portrait (0.75) and a square stay portrait. */
      landscapeAt: z.number().min(1).max(2),
      hysteresis: z.number().min(0).max(0.2),
    }),
    /** The logical landscape frame (base px), wider than tall. */
    landscapeFrame: z
      .strictObject({
        width: z.number().int().min(480).max(1600),
        height: z.number().int().min(320).max(900),
      })
      .refine((f) => f.width > f.height, 'landscapeFrame: wider than tall'),
    landscape: z.strictObject({
      hub: z.boolean(),
      room: z.boolean(),
      result: z.boolean(),
      catalog: z.boolean(),
      settings: z.boolean(),
    }),
    /** Р8c: the landscape room (STYLE §21.5): the delivery area of trash, inside the frame. */
    landscapeRoom: z.strictObject({
      deliveryWindow: z
        .strictObject({
          left: z.number().min(0),
          top: z.number().min(0),
          right: z.number(),
          bottom: z.number(),
        })
        .refine((w) => w.right > w.left && w.bottom > w.top, 'deliveryWindow: not empty'),
    }),
  }),
  worldThemes: z.strictObject({
    todo: TODO,
    free: ID,
    paid: z.array(ID).min(1),
    front: z.strictObject({ u: z.number(), v: z.number() }),
    decor: z.record(
      ID,
      z.strictObject({
        noClouds: z.boolean().optional(),
        far: z.array(DECOR_SPOT).optional(),
        sky: z.array(DECOR_SPOT).optional(),
        lot: z
          .array(
            z.strictObject({
              asset: PART_ID,
              u: z.number(),
              v: z.number(),
              scale: z.number(),
              z: z.number().optional(),
              move: DECOR_MOVE.optional(),
            }),
          )
          .optional(),
        front: z
          .strictObject({
            asset: PART_ID,
            count: z.number().int().min(1).max(80),
            seed: z.number().int(),
            minScale: z.number().min(0.1),
            maxScale: z.number().min(0.1),
            move: z.enum(['flake', 'petal']),
          })
          .optional(),
      }),
    ),
  }),
  economy: z.strictObject({
    todo: TODO,
    startingCoins: z.number().int().min(0),
    stars: z.strictObject({
      todo: TODO,
      thresholds: z.tuple([z.number(), z.number(), z.number()]),
      multipliers: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    }),
    scoring: z.strictObject({
      /** A premium look of the favorite style: a bonus over `primary`. */
      premium: z.number().min(0).max(2),
      primary: z.number().min(0).max(1),
      secondary: z.number().min(0).max(1),
      other: z.number().min(0).max(1),
    }),
    emotion: z.strictObject({
      todo: TODO,
      happyFrom: z.number().gt(0).max(1),
      doubtfulFrom: z.number().gt(0).max(1),
    }),
    rewarded: z.strictObject({
      payoutMultiplier: z.number().min(1),
      gift: z.strictObject({
        options: z.number().int().min(1),
        minRecipes: z.number().int().min(1),
        recentMemory: z.number().int().min(0),
      }),
    }),
    cleaning: z.strictObject({
      todo: TODO,
      stainDoneThreshold: z.number().gt(0).max(1),
      floorDamagedChance: z.number().min(0).max(1),
      furnitureShare: z
        .strictObject({ min: z.number().gt(0).max(1), max: z.number().gt(0).max(1) })
        .refine((s) => s.min <= s.max, 'furnitureShare: min > max'),
      furnitureMin: z.number().int().min(0),
    }),
    generator: z.strictObject({
      todo: TODO,
      baseSeed: UINT32,
      closedStyleChance: z.number().min(0).max(1),
      namedClientChance: z.number().min(0).max(1),
      twoRoomChance: z.number().min(0).max(1),
      twoRoomBonus: z.number().min(1),
      mixedRoomsChance: z.number().min(0).max(1),
      maxSameStyleInRow: z.number().int().min(0),
    }),
    // Р7: the boost of a style just bought, the streak of a run, the parcel of every n-th order.
    styleBoost: z.strictObject({
      todo: TODO,
      orders: z.number().int().min(0),
      weight: z.number().min(0).max(1),
    }),
    streak: z.strictObject({
      todo: TODO,
      multipliers: z.array(z.number().min(1)).min(1),
    }),
    sessionGift: z.strictObject({
      todo: TODO,
      every: z.number().int().min(0),
      variantWeight: z.number().min(0),
      coins: z
        .array(z.strictObject({ amount: z.number().int().min(1), weight: z.number().positive() }))
        .min(1),
    }),
    catalog: z.strictObject({
      todo: TODO,
      stylePrices: z.record(z.string(), z.number().int().min(1)),
      variantPrice: z.number().int().min(1),
    }),
    themes: z.strictObject({
      todo: TODO,
      prices: z.record(z.string(), z.number().int().min(1)),
    }),
    goal: z.strictObject({
      todo: TODO,
      includeVariants: z.boolean(),
      visible: z.boolean(),
    }),
  }),
  feel: z.strictObject({
    todo: TODO,
    zoneHighlight: z.boolean(),
    autoAdvance: z.boolean(),
    autoAdvanceDelayMs: z.number().min(0).max(2000),
    reactHoldMs: z.number().min(200).max(5000),
    reactDurationMs: z.number().min(60).max(1000),
    reactScale: z.number().min(1).max(1.5),
    highlightPulseMs: z.number().min(200).max(2000),
    zoneSilhouette: z.boolean(),
    silhouettePulseMs: z.number().min(600).max(6000),
    silhouetteAlphaMin: z.number().min(0).max(1),
    silhouetteAlphaMax: z.number().min(0).max(1),
    itemAppearMs: z.number().min(0).max(800),
    glowPulseMs: z.number().min(800).max(8000),
    swayPeriodMs: z.number().min(1500).max(10000),
    swayAngle: z.number().min(0).max(4),
    cameraOverviewScale: z.number().min(1).max(2),
    cameraMidScale: z.number().min(1).max(2),
    cameraZoneScale: z.number().min(1).max(2),
    cameraFocusX: z.number().min(100).max(260),
    cameraFocusY: z.number().min(200).max(380),
    cameraTravelMs: z.number().min(0).max(1500),
    trayRevealMs: z.number().min(0).max(800),
    backdropSampleMs: z.number().min(100).max(1000),
    backdropFadeMs: z.number().min(0).max(800),
    cameraFrictionPerSec: z.number().min(1).max(20),
    cameraPinchGain: z.number().min(0.5).max(2),
    cameraWheelStep: z.number().min(0.05).max(0.4),
    dirtFadeMs: z.number().min(0).max(1500),
    dirtStepFade: z.number().min(0).max(1),
    cleanWaveMs: z.number().min(200).max(3000),
    cleanWaveBursts: z.number().int().min(0).max(30),
    deliveryInset: z.number().min(0).max(40),
    flickMinSpeed: z.number().min(300).max(3000),
    flyMs: z.number().min(100).max(1000),
    magnetScale: z.number().min(1).max(1.4),
    deliveryPulseMs: z.number().min(300).max(2500),
    pickScale: z.number().min(1).max(1.4),
    bounceMs: z.number().min(60).max(600),
    brushRadius: z.number().min(4).max(30),
    stainThreshold: z.number().min(0.5).max(1),
    peelRadius: z.number().min(6).max(40),
    peelThreshold: z.number().min(0.5).max(1),
    peelFollowHz: z.number().min(2).max(20),
    peelCurlRadius: z.number().min(4).max(24),
    peelLift: z.number().min(0).max(1.5),
    peelFallMs: z.number().min(300).max(1500),
    peelFallGravity: z.number().min(800).max(4000),
    fxShakePx: z.number().min(0).max(3),
    fxPulse: z.number().min(0).max(0.08),
    fxPulseMs: z.number().min(60).max(400),
    fxTileShards: z.number().min(1).max(4),
    fxPuffShare: z.number().min(0).max(1),
    fxMaxBits: z.number().min(8).max(80),
    fxMaxClouds: z.number().min(2).max(24),
    fxCloudsPerFrame: z.number().min(1).max(6),
    furniturePickScale: z.number().min(0.5).max(1.3),
    sparkCount: z.number().min(0).max(40),
    hubZoomScale: z.number().min(1.5).max(4),
    hubZoomMs: z.number().min(200).max(2500),
    hubVeilFrom: z.number().min(0).max(1),
    hubVeilMs: z.number().min(100).max(1500),
    hubIntroHoldMs: z.number().min(0).max(3000),
    hubUiFadeMs: z.number().min(0).max(800),
    hubPanMs: z.number().min(200).max(3000),
    hubFinishedHoldMs: z.number().min(0).max(3000),
    roomFlightHoldMs: z.number().min(0).max(2000),
    roomFlightRideMs: z.number().min(300).max(2500),
    hubCloudSpeed: z.number().min(0).max(30),
    hubSmokeMs: z.number().min(800).max(6000),
    hubMarkBounce: z.number().min(0).max(8),
    resultCurtainMs: z.number().min(300).max(4000),
    resultStarMs: z.number().min(100).max(1000),
    resultCoinMs: z.number().min(200).max(1500),
    resultFadeMs: z.number().min(0).max(800),
    tutorialDelayMs: z.number().min(0).max(5000),
    tutorialIdleMs: z.number().min(500).max(8000),
    tutorialTapMs: z.number().min(600).max(3000),
    resultSwapMs: z.number().min(100).max(1200),
    resultPanelMs: z.number().min(100).max(600),
    resultRibbonDelayMs: z.number().min(0).max(400),
    resultRibbonMs: z.number().min(150).max(700),
    resultBubbleDelayMs: z.number().min(0).max(500),
    resultBubbleMs: z.number().min(100).max(500),
    resultStarsAtMs: z.number().min(0).max(800),
    resultEmptyStarMs: z.number().min(100).max(500),
    resultStarPop: z.number().min(1).max(3),
    resultStarWobbleDeg: z.number().min(0).max(12),
    resultHopPx: z.number().min(0).max(16),
    resultHopMs: z.number().min(100).max(600),
    resultRingMs: z.number().min(150).max(700),
    resultSparkMs: z.number().min(150).max(700),
    resultRaysMs: z.number().min(100).max(600),
    resultConfettiCount: z.number().min(0).max(60),
    resultConfettiMs: z.number().min(400).max(1500),
    resultConfettiSpreadMs: z.number().min(0).max(800),
    resultPlaqueMs: z.number().min(100).max(600),
    resultInfoMs: z.number().min(100).max(600),
    resultZonesDelayMs: z.number().min(0).max(300),
    resultDoubleDelayMs: z.number().min(0).max(300),
    resultOfferDelayMs: z.number().min(0).max(300),
    resultCoinStepMs: z.number().min(20).max(200),
    resultMaxCoins: z.number().min(1).max(30),
    resultIdleDelayMs: z.number().min(0).max(3000),
    resultPulsePeriodMs: z.number().min(1500).max(8000),
    resultPulseScale: z.number().min(1).max(1.15),
    resultRaysSwayDeg: z.number().min(0).max(5),
    resultRaysSwayMs: z.number().min(2000).max(20000),
    resultGlintPeriodMs: z.number().min(1500).max(8000),
    resultChipMs: z.number().min(100).max(500),
    parcelsInOrder: z.boolean(),
    parcelsInCatalog: z.boolean(),
    parcelFallMs: z.number().min(300).max(1500),
    parcelFallHeight: z.number().min(40).max(300),
    parcelBounceHeight: z.number().min(0).max(40),
    parcelBounceMs: z.number().min(100).max(600),
    parcelOpenMs: z.number().min(100).max(800),
    parcelAutoOpenMs: z.number().min(100).max(1500),
    parcelPopMs: z.number().min(40).max(400),
    parcelBubbleOpenMs: z.number().min(100).max(1000),
    parcelStowMs: z.number().min(100).max(1200),
    themeGiftGesture: z.boolean(),
    themeGiftRibbonPull: z.number().min(10).max(120),
    giftSheetMs: z.number().min(0).max(800),
    giftSparkBursts: z.number().int().min(1).max(6),
    giftRevealMs: z.number().min(100).max(1500),
    giftHopHeight: z.number().min(0).max(40),
    giftGlowMs: z.number().min(200).max(2000),
    giftRevealBursts: z.number().int().min(0).max(6),
    surfaceSwapMs: z.number().min(0).max(1200),
    adNoticeMs: z.number().min(500).max(5000),
    autoCleanShowMs: z.number().min(0).max(60000),
    autoCleanPopMs: z.number().min(0).max(600),
    autoCleanPulseMs: z.number().min(2000).max(20000),
    autoCleanWaveMs: z.number().min(200).max(3000),
    houseBannerMs: z.number().min(400).max(4000),
    themeDriftMs: z.number().min(4000).max(40000),
    themeDriftPx: z.number().min(0).max(40),
    themeTwinkleMs: z.number().min(500).max(8000),
    themePulseMs: z.number().min(1000).max(10000),
    themePulseShare: z.number().min(0).max(0.2),
    themeBatMs: z.number().min(2000).max(20000),
    themeBatPx: z.number().min(0).max(150),
    themeGhostMs: z.number().min(1000).max(10000),
    themeHopMs: z.number().min(800).max(8000),
    themeHopPx: z.number().min(0).max(20),
    themeSwayMs: z.number().min(1000).max(10000),
    themeSwayDeg: z.number().min(0).max(15),
    themeFloatMs: z.number().min(1000).max(10000),
    themeFloatPx: z.number().min(0).max(40),
    themeMeteorMs: z.number().min(2000).max(20000),
    themeFlakeMs: z.number().min(3000).max(30000),
    themePetalMs: z.number().min(3000).max(30000),
    themeLidFlyMs: z.number().min(100).max(1500),
    themeWaveMs: z.number().min(300).max(3000),
    themeSwitchMs: z.number().min(300).max(2000),
    themeSparkBursts: z.number().min(0).max(10),
    unloadClosedRoom: z.boolean(),
    snapshotPreview: z.boolean(),
  }),
  parcels: z.strictObject({
    todo: TODO,
    atlas: ID,
    styleKind: PARCEL_KIND,
    kindByZone: z.record(ID, PARCEL_KIND),
    premiumKindByZone: z.record(ID, PARCEL_KIND),
    bandByZone: z.record(ID, z.string().regex(/^[a-z][a-z0-9-]*$/)),
    surfaceZones: z.array(ID),
    scale: z.strictObject({ min: z.number().min(0.3).max(1), max: z.number().min(1).max(4) }),
    bubbles: z
      .array(z.tuple([z.number().min(-60).max(60), z.number().min(-110).max(40)]))
      .length(6),
  }),
  sounds: z.strictObject({
    todo: TODO,
    mixer: z.strictObject({
      sfx: z.number().min(0).max(1),
      music: z.number().min(0).max(1),
      /** Music level under a fanfare or an ad, as a share of its own. */
      duckGain: z.number().min(0).max(1),
      duckFadeMs: z.number().min(0).max(2000),
      duckReleaseMs: z.number().min(0).max(4000),
    }),
    /** Sound of an item placed in the zone, by the material class of the zone. */
    placeByZone: z.record(ID, z.string()),
    sounds: z.record(
      z
        .string()
        .regex(/^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)?$/, 'camelCase key, optional .class'),
      z.strictObject({
        bus: z.enum(['sfx', 'music']),
        /** Takes of the sound; each take lists its files, one per format (Ogg first, then M4A). */
        variants: z.array(z.tuple([z.string(), z.string()])).min(1),
        volume: z.number().min(0).max(1),
        /** Shift of every play, cents. */
        detune: z.number().min(-1200).max(1200),
        /** Random pitch spread around it, +- cents (5% is about 85). */
        pitchSpread: z.number().min(0).max(400),
        volumeSpread: z.number().min(0).max(0.5),
        minGapMs: z.number().min(0).max(2000),
        /** Music ducks for this long when the sound plays; 0 for none. */
        duckMs: z.number().min(0).max(5000),
        loop: z.boolean(),
        /** Exact length of the loop, s: the loop is scheduled on it, not on the file's end (encoders pad it). */
        loopSeconds: z.number().positive().optional(),
      }),
    ),
  }),
  i18n: z.record(z.string(), z.string()),
};

const FILES = {
  styles: 'styles.json',
  rooms: 'rooms.json',
  recipes: 'recipes.json',
  variants: 'variants.json',
  appearance: 'appearance.json',
  clients: 'clients.json',
  orderTemplates: 'order-templates.json',
  manualOrders: 'orders.manual.json',
  houses: 'houses.json',
  houseGenerator: 'house-generator.json',
  hub: 'hub.json',
  economy: 'economy.json',
  feel: 'feel.json',
  parcels: 'parcels.json',
  worldThemes: 'world-themes.json',
  layout: 'layout.json',
  sounds: 'sounds.json',
  'i18n.en': 'i18n/en.json',
  'i18n.ru': 'i18n/ru.json',
};

/** Reads and validates every content file. Returns { errors, content } — empty errors means valid. */
export function validateContent(dir = CONTENT_DIR, artDir = ART_DIR) {
  const errors = [];
  const content = {};
  for (const [key, file] of Object.entries(FILES)) {
    let json;
    try {
      json = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    } catch (error) {
      errors.push(`${file}: ${error.message}`);
      continue;
    }
    const schema = schemas[key.startsWith('i18n') ? 'i18n' : key];
    const parsed = schema.safeParse(json);
    if (parsed.success) content[key] = parsed.data;
    else {
      for (const issue of parsed.error.issues) {
        errors.push(`${file}: ${issue.path.join('.') || '(root)'}: ${issue.message}`);
      }
    }
  }
  if (errors.length === 0) errors.push(...crossChecks(content, artDir));
  return { errors, content };
}

function duplicates(ids) {
  return ids.filter((id, i) => ids.indexOf(id) !== i);
}

function crossChecks(c, artDir) {
  const errors = [];
  const err = (message) => errors.push(message);
  const uniq = (file, label, ids) => {
    for (const id of new Set(duplicates(ids))) err(`${file}: duplicate ${label} id "${id}"`);
  };

  const styleIds = new Set(c.styles.map((s) => s.id));
  const roomIds = new Set(c.rooms.map((r) => r.id));
  const clientIds = new Set(c.clients.map((x) => x.id));
  const roomsById = new Map(c.rooms.map((r) => [r.id, r]));

  uniq(
    'styles.json',
    'style',
    c.styles.map((s) => s.id),
  );
  uniq(
    'rooms.json',
    'room',
    c.rooms.map((r) => r.id),
  );
  uniq(
    'recipes.json',
    'recipe',
    c.recipes.map((r) => r.id),
  );
  uniq(
    'variants.json',
    'variant',
    c.variants.map((v) => v.id),
  );
  uniq(
    'clients.json',
    'client',
    c.clients.map((x) => x.id),
  );
  uniq(
    'order-templates.json',
    'template',
    c.orderTemplates.map((t) => t.id),
  );
  uniq(
    'orders.manual.json',
    'order',
    c.manualOrders.map((o) => o.id),
  );
  uniq(
    'houses.json',
    'house',
    c.houses.map((h) => h.id),
  );
  uniq(
    'houses.json',
    'slot',
    c.houses.flatMap((h) => h.slots.map((s) => s.id)),
  );

  if (!c.styles.some((s) => s.defaultUnlocked))
    err('styles.json: no style is unlocked from the start');

  // Rooms: zones, dirt layout capacity.
  for (const room of c.rooms) {
    uniq(
      'rooms.json',
      `zone of ${room.id}`,
      room.zones.map((z) => z.id),
    );
    for (const zone of room.zones) {
      uniq(
        'rooms.json',
        `slot of ${room.id}/${zone.id}`,
        zone.slots.map((slot) => slot.id),
      );
      for (const slot of zone.slots) {
        if (slot.passes && new Set(slot.passes).size !== slot.passes.length)
          err(`rooms.json: ${room.id}/${zone.id}.${slot.id}: duplicate pass`);
      }
    }
    for (const kind of ['trash', 'stain']) {
      const { min, max } = room.dirtCounts[kind];
      if (min > max) err(`rooms.json: ${room.id}.dirtCounts.${kind}: min > max`);
      const capacity = room.dirtSpots.filter((s) => s.kinds.includes(kind)).length;
      if (capacity < max)
        err(`rooms.json: ${room.id}: ${capacity} ${kind} spots, up to ${max} needed`);
    }
    const need = room.dirtCounts.trash.max + room.dirtCounts.stain.max;
    if (room.dirtSpots.length < need)
      err(`rooms.json: ${room.id}: ${room.dirtSpots.length} spots, up to ${need} needed`);
    uniq(
      'rooms.json',
      `dirt spot of ${room.id}`,
      room.dirtSpots.map((s) => `${s.u},${s.v}`),
    );
    for (const s of room.dirtSpots) {
      if (s.u >= room.grid.width || s.v >= room.grid.height)
        err(`rooms.json: ${room.id}: spot ${s.u},${s.v} is outside the grid`);
    }

    // Removals (Ф10): old furniture and walls that can become tasks; dirt must not hide behind them.
    const { removals } = room;
    for (const [name, count, size] of [
      ['wallpaperCount', removals.wallpaperCount, removals.wallPlanes.length],
    ]) {
      if (count.min > count.max) err(`rooms.json: ${room.id}.removals.${name}: min > max`);
      if (count.max > size)
        err(`rooms.json: ${room.id}.removals.${name}: up to ${count.max} of ${size} candidates`);
    }
    uniq(
      'rooms.json',
      `furniture of ${room.id}`,
      removals.furniture.map((f) => f.id),
    );
    uniq('rooms.json', `wall plane of ${room.id}`, removals.wallPlanes);
    const metas = readMetas(artDir, room.id);
    for (const piece of removals.furniture) {
      const meta = metas.get(piece.id);
      if (!meta || meta.state !== 'before' || !piece.id.startsWith('old-'))
        err(`rooms.json: ${room.id}: furniture "${piece.id}" is not an old-* asset of the room`);
    }
    for (const meta of metas.values()) {
      if (!meta.id.startsWith('old-') || !meta.place || !meta.footprint) continue;
      const { u, v } = meta.place;
      const { du, dv } = meta.footprint;
      const hidden = room.dirtSpots.find(
        (s) =>
          s.u >= u - DIRT_MARGIN &&
          s.u <= u + du + DIRT_MARGIN &&
          s.v >= v - DIRT_MARGIN &&
          s.v <= v + dv + DIRT_MARGIN,
      );
      if (hidden)
        err(`rooms.json: ${room.id}: dirt spot ${hidden.u},${hidden.v} lies under ${meta.id}`);
    }
  }

  // Variants (STYLE §13.8, §13.9, TZ «Разнообразие мебели», «Премиум в стиле клиента»). A standard
  // entry is one per (room, zone, style): palette = style, two recipes (A, B). A premium entry is
  // one per (room, zone, style) too: a set of premium recipes times the four premium palettes.
  const standard = new Map();
  const premium = new Map();
  const artCache = new Map();
  const metasInArt = (roomId) => {
    if (!artCache.has(roomId)) artCache.set(roomId, readMetas(artDir, roomId));
    return artCache.get(roomId);
  };
  const zonesInArt = (roomId) =>
    new Set(
      [...metasInArt(roomId).values()]
        .filter((m) => m.zone && m.state === 'after')
        .map((m) => m.zone),
    );
  const recipesById = new Map(c.recipes.map((r) => [r.id, r]));
  const usedRecipes = new Set();
  const checkedRecipes = new Map();
  const checkRecipe = (recipe, styleKey, isPremium) => {
    const key = `${styleKey}/${isPremium}`;
    const seen = checkedRecipes.get(recipe.id);
    if (seen !== undefined) {
      if (seen !== key)
        err(
          `recipes.json: ${recipe.id}: used by variants of different styles or tiers ("${seen}", "${key}")`,
        );
      return;
    }
    checkedRecipes.set(recipe.id, key);
    errors.push(
      ...checkRecipeParts(
        recipe,
        styleKey,
        isPremium,
        roomsById.get(recipe.roomTypeId),
        metasInArt,
      ),
    );
  };
  const palettes = new Map();
  const paletteFile = (id) => {
    if (!palettes.has(id)) palettes.set(id, readPalette(artDir, id));
    return palettes.get(id);
  };
  const premiumPalettes = readPremiumPaletteIds(artDir);
  for (const v of c.variants) {
    const room = roomsById.get(v.roomTypeId);
    if (!room) err(`variants.json: ${v.id}: unknown room "${v.roomTypeId}"`);
    else if (!room.zones.some((z) => z.id === v.zoneId))
      err(`variants.json: ${v.id}: zone "${v.zoneId}" is not in ${v.roomTypeId}`);
    if (!styleIds.has(v.styleId)) err(`variants.json: ${v.id}: unknown style "${v.styleId}"`);
    const isPremium = v.tier === 'premium';
    const key = `${v.roomTypeId}/${v.zoneId}/${v.styleId}`;
    const expected = `${v.roomTypeId}/${v.zoneId}_${isPremium ? 'premium_' : ''}${v.styleId}`;
    if (v.id !== expected) err(`variants.json: id "${v.id}" should be "${expected}"`);
    (isPremium ? premium : standard).set(key, ((isPremium ? premium : standard).get(key) ?? 0) + 1);

    if (isPremium) {
      if (v.palette !== undefined)
        err(`variants.json: ${v.id}: a premium set has palettes, not palette`);
      const set = new Set(v.palettes ?? []);
      for (const id of premiumPalettes)
        if (!set.has(id)) err(`variants.json: ${v.id}: premium palette "${id}" is missing`);
      for (const id of set)
        if (!premiumPalettes.includes(id))
          err(`variants.json: ${v.id}: "${id}" is not a premium palette of art/palettes/premium`);
      if (v.recipeIds.length !== PREMIUM_RECIPES_PER_STYLE)
        err(
          `variants.json: ${v.id}: ${v.recipeIds.length} premium recipes, expected ${PREMIUM_RECIPES_PER_STYLE}`,
        );
    } else {
      if (v.palettes !== undefined)
        err(`variants.json: ${v.id}: a standard variant has a palette, not palettes`);
      if (v.palette !== v.styleId)
        err(`variants.json: ${v.id}: palette "${v.palette}" must equal the style "${v.styleId}"`);
      if (v.recipeIds.length !== RECIPES_PER_STYLE)
        err(
          `variants.json: ${v.id}: ${v.recipeIds.length} recipes, expected ${RECIPES_PER_STYLE} (A, B)`,
        );
      const palette = paletteFile(v.palette ?? '');
      if (palette.error) err(`variants.json: ${v.id}: palette "${v.palette}": ${palette.error}`);
      else if (palette.ad)
        err(`variants.json: ${v.id}: palette "${v.palette}" is a premium palette`);
    }
    if (new Set(v.recipeIds).size !== v.recipeIds.length)
      err(`variants.json: ${v.id}: a recipe is listed twice`);

    for (const recipeId of v.recipeIds) {
      const recipe = recipesById.get(recipeId);
      if (!recipe) err(`variants.json: ${v.id}: unknown recipe "${recipeId}"`);
      else {
        usedRecipes.add(recipe.id);
        if (recipe.roomTypeId !== v.roomTypeId || recipe.zoneId !== v.zoneId)
          err(
            `variants.json: ${v.id}: recipe "${recipe.id}" is for ${recipe.roomTypeId}/${recipe.zoneId}`,
          );
        else checkRecipe(recipe, v.styleId, isPremium);
      }
    }
    const zones = zonesInArt(v.roomTypeId);
    if (!zones.has(v.zoneId))
      err(
        `variants.json: ${v.id}: no "after" asset of zone "${v.zoneId}" in ${artDir}/src/${v.roomTypeId}`,
      );
  }
  for (const recipe of c.recipes) {
    if (!usedRecipes.has(recipe.id)) err(`recipes.json: ${recipe.id}: no variant uses this recipe`);
  }
  // Every part in art/ belongs to a recipe, as its main file or as a further form of a slot. Zone
  // companions (no `kind: part`) are not parts: they are drawn with any variant of the zone and need
  // no recipe (STYLE §13.6).
  const usedParts = new Set(
    c.recipes.flatMap((r) => {
      const room = roomsById.get(r.roomTypeId);
      const zone = room?.zones.find((x) => x.id === r.zoneId);
      if (!zone) return [];
      const forms = Object.entries(r.altForms ?? {}).flatMap(([slot, list]) =>
        list.map((form) => recipeFiles(zone, { parts: { [slot]: form } })),
      );
      return [recipeFiles(zone, r), ...forms].flat().map((f) => `${r.roomTypeId}/${f.assetId}`);
    }),
  );
  for (const room of c.rooms) {
    for (const meta of metasInArt(room.id).values()) {
      if (meta.kind === 'part' && !usedParts.has(`${room.id}/${meta.id}`))
        err(`art/src/${room.id}/${meta.id}: part is not in any recipe`);
    }
  }
  for (const room of c.rooms) {
    for (const zone of room.zones) {
      for (const style of styleIds) {
        for (const [label, counts] of [
          ['standard', standard],
          ['premium', premium],
        ]) {
          const n = counts.get(`${room.id}/${zone.id}/${style}`) ?? 0;
          if (n !== 1)
            err(
              `variants.json: ${room.id}/${zone.id} has ${n} ${label} variants of style "${style}", expected 1`,
            );
        }
      }
    }
  }

  errors.push(...checkAppearance(c, styleIds, metasInArt, artDir));
  errors.push(...checkHub(c, styleIds, metasInArt(HUB_ROOM), artDir));

  // Clients, templates, manual orders, houses.
  for (const x of c.clients) {
    // Named clients keep the look of their portrait; accessories go to generated guests only
    // (TZ 26.10.2026).
    if (x.portrait.accessories.length > 0)
      err(`clients.json: ${x.id}: a named client has no accessories`);
    if (!styleIds.has(x.favoriteStyleId))
      err(`clients.json: ${x.id}: unknown style "${x.favoriteStyleId}"`);
    if (!styleIds.has(x.secondaryStyleId))
      err(`clients.json: ${x.id}: unknown secondary style "${x.secondaryStyleId}"`);
    else if (x.secondaryStyleId === x.favoriteStyleId)
      err(`clients.json: ${x.id}: secondaryStyleId must differ from favoriteStyleId`);
  }
  for (const s of c.styles) {
    if (s.defaultUnlocked && !c.clients.some((x) => x.favoriteStyleId === s.id))
      err(`clients.json: no client likes the open style "${s.id}"; the generator could run dry`);
  }
  for (const t of c.orderTemplates) {
    if (t.baseReward.min > t.baseReward.max)
      err(`order-templates.json: ${t.id}: baseReward min > max`);
    for (const r of t.roomTypeIds)
      if (!roomIds.has(r)) err(`order-templates.json: ${t.id}: unknown room "${r}"`);
    if (t.roomTypeIds.length !== 1)
      err(
        `order-templates.json: ${t.id}: a template is one room; two-room orders are made from two`,
      );
    const generated = c.houseGenerator?.roomTypes ?? [];
    if (
      !generated.includes(t.roomTypeIds[0]) &&
      !c.houses.some((h) =>
        fits(
          t.roomTypeIds,
          h.slots.map((s) => s.roomTypeId),
        ),
      )
    ) {
      err(`order-templates.json: ${t.id}: no house has the rooms this template needs`);
    }
  }
  const usedRooms = new Set([
    ...c.houses.flatMap((h) => h.slots.map((s) => s.roomTypeId)),
    ...(c.houseGenerator?.roomTypes ?? []),
  ]);
  for (const room of usedRooms) {
    if (!c.orderTemplates.some((t) => t.roomTypeIds.length === 1 && t.roomTypeIds[0] === room)) {
      err(
        `order-templates.json: no single-room template for "${room}"; a house could stall on its last room`,
      );
    }
  }
  for (const o of c.manualOrders) {
    if (!clientIds.has(o.clientId))
      err(`orders.manual.json: ${o.id}: unknown client "${o.clientId}"`);
    if (!styleIds.has(o.wishStyleId))
      err(`orders.manual.json: ${o.id}: unknown style "${o.wishStyleId}"`);
    const client = c.clients.find((x) => x.id === o.clientId);
    if (client && client.favoriteStyleId !== o.wishStyleId)
      err(`orders.manual.json: ${o.id}: wishStyleId must be the favorite style of "${o.clientId}"`);
    for (const r of o.roomTypeIds)
      if (!roomIds.has(r)) err(`orders.manual.json: ${o.id}: unknown room "${r}"`);
    if (o.cleaning) {
      if (new Set(o.cleaning.wallpaper).size !== o.cleaning.wallpaper.length)
        err(`orders.manual.json: ${o.id}: cleaning.wallpaper repeats a wall`);
      for (const r of o.roomTypeIds) {
        const room = c.rooms.find((x) => x.id === r);
        for (const plane of o.cleaning.wallpaper)
          if (room && !room.removals.wallPlanes.includes(plane))
            err(`orders.manual.json: ${o.id}: room "${r}" has no wall "${plane}" to strip`);
        for (const kind of ['trash', 'stain']) {
          const wanted = o.cleaning[kind];
          const spots = room ? room.dirtSpots.filter((s) => s.kinds.includes(kind)).length : 0;
          if (wanted !== undefined && wanted > spots)
            err(
              `orders.manual.json: ${o.id}: room "${r}" has ${spots} spots for ${wanted} ${kind}`,
            );
        }
      }
    }
    // Р7: preset zones are zones of every room of the order, each with a variant in its style.
    const preset = o.presetZones ?? [];
    if (new Set(preset).size !== preset.length)
      err(`orders.manual.json: ${o.id}: presetZones repeats a zone`);
    for (const r of o.roomTypeIds) {
      const room = c.rooms.find((x) => x.id === r);
      for (const zone of preset) {
        if (room && !room.zones.some((z) => z.id === zone))
          err(`orders.manual.json: ${o.id}: room "${r}" has no zone "${zone}" to preset`);
        const variant = c.variants.find(
          (v) =>
            v.roomTypeId === r &&
            v.zoneId === zone &&
            v.styleId === o.wishStyleId &&
            v.tier !== 'premium',
        );
        if (room && !variant)
          err(`orders.manual.json: ${o.id}: no ${o.wishStyleId} variant for preset zone "${zone}"`);
      }
      if (room && preset.length >= room.zones.length)
        err(`orders.manual.json: ${o.id}: presetZones leaves nothing to choose in "${r}"`);
    }
  }
  for (const h of c.houses) {
    for (const s of h.slots)
      if (!roomIds.has(s.roomTypeId)) err(`houses.json: ${s.id}: unknown room "${s.roomTypeId}"`);
  }

  // Economy.
  const { stars, catalog, generator, scoring, emotion } = c.economy;
  if (!(0 < emotion.doubtfulFrom && emotion.doubtfulFrom < emotion.happyFrom))
    err('economy.json: emotion thresholds must satisfy 0 < doubtfulFrom < happyFrom <= 1');
  if (!(scoring.other <= scoring.secondary && scoring.secondary <= scoring.primary))
    err('economy.json: scoring must satisfy other <= secondary <= primary');
  if (scoring.primary <= 0) err('economy.json: scoring.primary must be above 0');
  const [t1, t2, t3] = stars.thresholds;
  if (!(0 < t1 && t1 < t2 && t2 < t3 && t3 <= 1))
    err('economy.json: stars.thresholds must be ascending within (0, 1]');
  if (stars.multipliers.some((m) => !(m > 0)))
    err('economy.json: stars.multipliers must all be above 0 (any result pays)');
  if (stars.multipliers.some((m, i, all) => i > 0 && m < all[i - 1]))
    err('economy.json: stars.multipliers must not decrease');
  for (const id of Object.keys(catalog.stylePrices)) {
    if (!styleIds.has(id)) err(`economy.json: catalog.stylePrices: unknown style "${id}"`);
  }
  for (const s of c.styles) {
    if (!s.defaultUnlocked && catalog.stylePrices[s.id] === undefined)
      err(`economy.json: closed style "${s.id}" has no price`);
  }
  if (generator.closedStyleChance > 0 && c.styles.every((s) => s.defaultUnlocked)) {
    err('economy.json: closedStyleChance is set but every style is unlocked');
  }

  // i18n: both languages carry the same keys, and every key the content points at exists. The
  // untranslated keys are EN only (the name of the game, rule 3.5.1): UNTRANSLATED_KEYS in i18n.ts.
  const untranslated = new Set(['game.title']);
  const en = Object.keys(c['i18n.en']);
  const ru = new Set(Object.keys(c['i18n.ru']));
  for (const key of en) {
    if (untranslated.has(key)) {
      if (ru.has(key)) err(`i18n/ru.json: "${key}" is EN only (the name of the game), remove it`);
    } else if (!ru.has(key)) err(`i18n/ru.json: missing key "${key}"`);
  }
  for (const key of ru) if (!(key in c['i18n.en'])) err(`i18n/en.json: missing key "${key}"`);
  const needKeys = [
    ...c.styles.map((s) => `style.${s.id}`),
    ...c.rooms.map((r) => `room.${r.id}`),
    ...c.rooms.flatMap((r) => r.zones.map((z) => `zone.${z.id}`)),
    ...c.clients.map((x) => x.nameKey),
    ...c.appearance.nameKeys,
    ...c.manualOrders.flatMap((o) => (o.wishKey ? [o.wishKey] : [])),
  ];
  for (const key of needKeys) if (!(key in c['i18n.en'])) err(`i18n/en.json: missing key "${key}"`);
  errors.push(...checkSounds(c));
  errors.push(...checkParcels(c, artDir));
  errors.push(...checkWorldThemes(c, artDir));
  return errors;
}

/**
 * The world themes (STYLE §17): the themes sold are the ones with a price, each has its palettes
 * (one per facade palette of the generator) and every decor piece the layout names.
 */
function checkWorldThemes(c, artDir) {
  const errors = [];
  const err = (message) => errors.push(message);
  const themes = c.worldThemes;
  const priced = Object.keys(c.economy.themes.prices);
  if (priced.join() !== themes.paid.join())
    err(
      'world-themes.json: paid themes differ from economy.json themes.prices (same ids, same order)',
    );
  for (const id of priced) {
    if (c['i18n.en'][`theme.${id}`] === undefined) err(`i18n/en.json: missing key "theme.${id}"`);
  }
  if (c['i18n.en'][`theme.${themes.free}`] === undefined)
    err(`i18n/en.json: missing key "theme.${themes.free}"`);
  const facades = c.houseGenerator.palettes;
  for (const theme of themes.paid) {
    const dir = join(artDir, 'src', HUB_ROOM, 'themes', theme);
    for (const facade of facades) {
      if (!existsSync(join(dir, `${facade}.json`)))
        err(
          `world-themes.json: theme "${theme}" has no palette art/src/${HUB_ROOM}/themes/${theme}/${facade}.json`,
        );
    }
    const decor = themes.decor[theme];
    if (!decor) continue;
    const named = [
      ...(decor.far ?? []),
      ...(decor.sky ?? []),
      ...(decor.lot ?? []),
      ...(decor.front ? [decor.front] : []),
    ];
    for (const piece of named) {
      if (!existsSync(join(dir, `decor-${theme}-${piece.asset}.svg`)))
        err(`world-themes.json: ${theme}: no art decor-${theme}-${piece.asset}.svg`);
    }
  }
  for (const theme of Object.keys(themes.decor)) {
    if (!themes.paid.includes(theme)) err(`world-themes.json: decor of unknown theme "${theme}"`);
  }
  return errors;
}

/** The packaging of a zone: only zones that exist, and the packaging art is all there. */
function checkParcels(c, artDir) {
  const errors = [];
  const zones = new Set(c.rooms.flatMap((r) => r.zones.map((z) => z.id)));
  for (const zone of Object.keys(c.parcels.premiumKindByZone)) {
    if (!zones.has(zone)) errors.push(`parcels.json: premiumKindByZone: unknown zone "${zone}"`);
  }
  for (const zone of c.parcels.surfaceZones) {
    if (!zones.has(zone)) errors.push(`parcels.json: surfaceZones: unknown zone "${zone}"`);
  }
  for (const zone of Object.keys(c.parcels.kindByZone)) {
    if (!zones.has(zone)) errors.push(`parcels.json: kindByZone: unknown zone "${zone}"`);
  }
  for (const [zone, band] of Object.entries(c.parcels.bandByZone)) {
    if (!zones.has(zone)) errors.push(`parcels.json: bandByZone: unknown zone "${zone}"`);
    if (!existsSync(join(artDir, 'src', c.parcels.atlas, `${band}.svg`))) {
      errors.push(`parcels.json: bandByZone.${zone}: no art "${c.parcels.atlas}/${band}"`);
    }
  }
  for (const [zone, kind] of [
    ...Object.entries(c.parcels.kindByZone),
    ...Object.entries(c.parcels.premiumKindByZone),
  ]) {
    if (kind === 'long' && !(zone in c.parcels.bandByZone)) {
      errors.push(`parcels.json: ${zone} comes in a long box but has no bandByZone`);
    }
  }
  // The pieces of each packaging (art/STYLE.md §19.1).
  const needed = {
    box: ['box-closed', 'box-tape', 'box-half', 'box-open'],
    long: ['long-closed', 'long-open', 'long-lid'],
    crate: ['crate-closed', 'crate-straps', 'crate-loose', 'crate-open', 'crate-lid'],
    bubble: [
      'bubble-closed',
      'bubble-popped',
      'bubble-flash',
      'bubble-scrap-a',
      'bubble-scrap-b',
      'bubble-scrap-c',
    ],
  };
  const kinds = new Set([
    c.parcels.styleKind,
    ...Object.values(c.parcels.kindByZone),
    ...Object.values(c.parcels.premiumKindByZone),
  ]);
  for (const kind of kinds) {
    for (const id of [...needed[kind], 'parcel-shadow']) {
      if (!existsSync(join(artDir, 'src', c.parcels.atlas, `${id}.svg`))) {
        errors.push(`parcels.json: ${kind}: no art "${c.parcels.atlas}/${id}"`);
      }
    }
  }
  return errors;
}

/**
 * The sound bank: every zone of every room has a placing sound, the files exist as sources, and
 * the two files of a take are the same recording in the two formats.
 */
function checkSounds(c) {
  const errors = [];
  const { sounds, placeByZone } = c.sounds;
  const zones = new Set(c.rooms.flatMap((r) => r.zones.map((z) => z.id)));
  for (const zone of zones) {
    if (!(zone in placeByZone))
      errors.push(`sounds.json: placeByZone has no sound for zone "${zone}"`);
  }
  for (const [zone, key] of Object.entries(placeByZone)) {
    if (!zones.has(zone)) errors.push(`sounds.json: placeByZone: unknown zone "${zone}"`);
    if (!(key in sounds)) errors.push(`sounds.json: placeByZone.${zone}: no sound "${key}"`);
  }
  for (const [key, sound] of Object.entries(sounds)) {
    if (sound.loop && sound.variants.length !== 1) {
      errors.push(`sounds.json: ${key}: a looping sound has exactly one take`);
    }
    if (sound.loopSeconds !== undefined && !sound.loop) {
      errors.push(`sounds.json: ${key}: loopSeconds is for a looping sound`);
    }
    for (const [ogg, m4a] of sound.variants) {
      if (!ogg.endsWith('.ogg') || !m4a.endsWith('.m4a') || ogg.slice(0, -4) !== m4a.slice(0, -4)) {
        errors.push(`sounds.json: ${key}: a take is [x.ogg, x.m4a], got [${ogg}, ${m4a}]`);
        continue;
      }
      try {
        if (!existsSync(sourceOf(ogg)))
          errors.push(`sounds.json: ${key}: no source ${AUDIO_SRC_DIR}/… for ${ogg}`);
      } catch (error) {
        errors.push(`sounds.json: ${key}: ${error.message}`);
      }
    }
  }
  return errors;
}

/** Content id -> art file id: `skin_1` is `skin-1`. */
const artId = (id) => id.replace(/_/g, '-');

/**
 * The parts of the generator and of the named clients exist in art/src/portraits with the right
 * role, hair parts take the hair colour, and every client looks like something the generator
 * could also make (at most one accessory per slot).
 */
function checkAppearance(c, styleIds, metasInArt, artDir) {
  const errors = [];
  const err = (message) => errors.push(message);
  const a = c.appearance;
  const portraits = metasInArt('portraits');
  const hasPart = (list, id, part) => {
    const meta = portraits.get(artId(id));
    if (!meta) err(`appearance.json: ${list} "${id}": no art/src/portraits/${artId(id)}.meta.json`);
    else if (meta.part !== part)
      err(`appearance.json: ${list} "${id}": meta.part is "${meta.part}", expected "${part}"`);
    return meta;
  };
  for (const [list, part] of [
    ['skins', 'skin'],
    ['hairs', 'hair'],
    ['outfits', 'outfit'],
  ]) {
    for (const id of a[list]) {
      const meta = hasPart(list, id, part);
      const uses = (m) => (m?.tokens ?? []).some((t) => t.startsWith('hairc.'));
      if (list === 'hairs' && meta && !uses(meta))
        err(
          `appearance.json: hairs "${id}": does not use the hairc material, its colour would not change`,
        );
      const back = portraits.get(`${artId(id)}-back`);
      if (list === 'hairs' && back && !uses(back))
        err(`appearance.json: hairs "${id}": the back layer does not use the hairc material`);
    }
  }
  for (const [list, ids] of [
    ['skins', a.skins],
    ['hairs', a.hairs],
    ['hairColors', a.hairColors],
    ['outfits', a.outfits],
    ['slots', a.slots],
    ['accessories', a.accessories.map((x) => x.id)],
  ]) {
    for (const id of new Set(duplicates(ids)))
      err(`appearance.json: duplicate id "${id}" in ${list}`);
  }

  let tokenMaterials;
  try {
    tokenMaterials = new Set(
      Object.keys(
        JSON.parse(readFileSync(join(artDir, 'palettes', 'tokens.json'), 'utf8')).materials,
      ),
    );
  } catch (error) {
    err(
      `appearance.json: ${artDir}/palettes/tokens.json not readable (${error.code ?? error.message})`,
    );
    tokenMaterials = new Set();
  }
  for (const color of a.hairColors) {
    if (!tokenMaterials.has(color))
      err(`appearance.json: hairColors "${color}" is not a token material`);
  }

  for (const acc of a.accessories) {
    if (!a.slots.includes(acc.slot))
      err(`appearance.json: accessory "${acc.id}": slot "${acc.slot}" is not in slots`);
    hasPart('accessories', acc.id, acc.slot);
    for (const style of acc.ownBy) {
      if (!styleIds.has(style))
        err(`appearance.json: accessory "${acc.id}": unknown style "${style}"`);
    }
  }
  for (const slot of a.slots) {
    if (!a.accessories.some((x) => x.slot === slot))
      err(`appearance.json: slot "${slot}" has no accessory`);
  }

  // Every emotion has its face, and the frame the portrait sits in exists.
  for (const emotion of EMOTIONS) {
    for (const part of ['eyes', 'brows', 'mouth']) {
      if (!portraits.has(`${part}-${emotion}`))
        err(`art/src/portraits/${part}-${emotion}: missing, emotion "${emotion}" cannot be shown`);
    }
  }
  if (!portraits.has('blush')) err('art/src/portraits/blush: missing');
  for (const id of ['portrait-back', 'portrait-ring']) {
    if (!metasInArt('ui').has(id)) err(`art/src/ui/${id}: missing`);
  }

  for (const x of c.clients) {
    const p = x.portrait;
    const at = `clients.json: ${x.id}`;
    for (const [field, list] of [
      ['skin', a.skins],
      ['hair', a.hairs],
      ['outfit', a.outfits],
      ['hairColor', a.hairColors],
    ]) {
      if (!list.includes(p[field])) err(`${at}: ${field} "${p[field]}" is not in appearance.json`);
    }
    const slots = [];
    for (const id of p.accessories) {
      const acc = a.accessories.find((y) => y.id === id);
      if (!acc) err(`${at}: unknown accessory "${id}"`);
      else slots.push(acc.slot);
    }
    for (const slot of new Set(duplicates(slots))) err(`${at}: two accessories in slot "${slot}"`);
  }
  return errors;
}

const HUB_ROOM = 'hub';

/** The hub scene's art (STYLE §14): everything hub.json names exists, houses have a palette and windows. */
function checkHub(c, styleIds, metas, artDir) {
  const errors = [];
  const err = (message) => errors.push(message);
  const hub = c.hub;
  const has = (id, where) => {
    if (!metas.has(id)) err(`hub.json: ${where}: no asset "${id}" in ${artDir}/src/${HUB_ROOM}`);
    return metas.get(id);
  };
  const needPoints = (id, names) => {
    const meta = id && metas.get(id);
    for (const name of names) {
      if (meta && !meta.points?.[name])
        err(`art/src/${HUB_ROOM}/${id}: no attachment point "${name}"`);
    }
  };

  for (const id of hub.background) has(id, 'background');
  hub.clouds.forEach((cloud) => has(cloud.asset, 'clouds'));
  has(hub.lot, 'lot');
  has(hub.house.flowers, 'house.flowers');
  hub.scenery.forEach((item) => has(item.asset, 'scenery'));
  has(hub.smoke.asset, 'smoke');
  has(hub.butterflies.asset, 'butterflies');
  has(hub.mark.asset, 'mark');

  // The parts of every form of every part (STYLE §14.3, §14.5). The house generator can pick any
  // of the forms it lists; the written houses use the forms of their shapes.
  const forms = Object.fromEntries(
    HOUSE_PARTS.map((part) => [
      part,
      [
        ...new Set([
          ...(c.houseGenerator?.forms[part] ?? []),
          ...c.houses.map((h) => h.shape[part]),
        ]),
      ],
    ]),
  );
  const base = Object.fromEntries(HOUSE_PARTS.map((part) => [part, forms[part][0]]));
  const looks = [...styleIds, 'premium'];
  for (const body of forms.body) {
    const facade = housePartIds({ ...base, body }).facade;
    has(facade, `body "${body}"`);
    needPoints(facade, [
      ...Array.from({ length: hub.house.windowSlots }, (_, n) => `window.${n}`),
      'door',
    ]);
    for (const roof of forms.roof) {
      const id = housePartIds({ ...base, body, roof }).roof;
      const meta = has(id, `roof "${roof}" of body "${body}"`);
      needPoints(id, ['chimney']);
      if (meta && meta.body !== body)
        err(`art/src/${HUB_ROOM}/${id}: body is "${meta.body}", expected "${body}"`);
      if (meta && !['f', 'r'].includes(meta.seat))
        err(`art/src/${HUB_ROOM}/${id}: seat is not "f" or "r"`);
    }
  }
  for (const chimney of forms.chimney) {
    for (const seat of ['f', 'r']) {
      const id = housePartIds({ ...base, chimney }).chimney(seat);
      const meta = has(id, `chimney "${chimney}" (${seat})`);
      needPoints(id, ['smoke']);
      if (meta && (meta.seat !== seat || meta.attach !== 'chimney'))
        err(`art/src/${HUB_ROOM}/${id}: expected seat "${seat}" and attach "chimney"`);
    }
  }
  for (const door of forms.door) has(housePartIds({ ...base, door }).door, `door "${door}"`);
  for (const fence of forms.fence) has(housePartIds({ ...base, fence }).fence, `fence "${fence}"`);
  for (const porch of forms.porch) {
    const id = housePartIds({ ...base, porch }).porch;
    has(id, `porch "${porch}"`);
    needPoints(id, hub.house.flowerPoints);
  }
  for (const windows of forms.windows) {
    const ids = housePartIds({ ...base, windows });
    for (const state of ['closed', 'open', 'shut'])
      has(ids.window(state), `windows "${windows}" (${state})`);
    for (const look of looks)
      has(ids.window('done', look), `windows "${windows}" (done in the look "${look}")`);
  }
  if (c.houseGenerator) {
    const g = c.houseGenerator;
    for (const id of g.palettes)
      if (!hubPaletteIds(artDir).includes(id))
        err(`house-generator.json: palette "${id}" is not in art/src/${HUB_ROOM}/palettes`);
    for (const id of g.roomTypes)
      if (!c.rooms.some((r) => r.id === id)) err(`house-generator.json: unknown room "${id}"`);
    if (g.minRooms > g.maxRooms) err('house-generator.json: minRooms > maxRooms');
    if (g.maxRooms > hub.house.windowSlots)
      err(
        `house-generator.json: ${g.maxRooms} rooms, the facade has ${hub.house.windowSlots} windows`,
      );
    if (g.maxRooms > g.roomTypes.length)
      err('house-generator.json: maxRooms is more than the room types (a type is used once)');
  }

  const palettes = hubPaletteIds(artDir);
  for (const house of c.houses) {
    if (!palettes.includes(house.facadePalette)) {
      err(
        `houses.json: ${house.id}: facadePalette "${house.facadePalette}" is not in art/src/${HUB_ROOM}/palettes`,
      );
    }
    if (house.slots.length > hub.house.windowSlots) {
      err(
        `houses.json: ${house.id}: ${house.slots.length} rooms, the facade has ${hub.house.windowSlots} windows`,
      );
    }
  }
  return errors;
}

/** Palettes of the hub: art/src/hub/palettes/<id>.json. */
function hubPaletteIds(artDir) {
  const dir = join(artDir, 'src', HUB_ROOM, 'palettes');
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.json') && f !== 'tokens.json')
        .map((f) => f.slice(0, -'.json'.length))
    : [];
}

/**
 * Art ids of the parts of a house (STYLE §14.2). Mirrors housePartsOf in
 * src/presentation/house-parts.ts (tests/house-parts.test.ts keeps the two in step): this script
 * runs on plain Node and cannot import TS.
 */
export function housePartIds(shape) {
  const suffix = (form, first) => (form === first ? '' : `-${form}`);
  return {
    facade: `house-facade${suffix(shape.body, 'classic')}`,
    roof: `house-roof${suffix(shape.roof, 'gable')}${suffix(shape.body, 'classic')}`,
    door: `house-door${suffix(shape.door, 'panel')}`,
    porch: `house-porch${suffix(shape.porch, 'canopy')}`,
    fence: `house-fence${suffix(shape.fence, 'picket')}`,
    chimney: (seat) => `house-chimney${suffix(shape.chimney, 'brick')}-${seat}`,
    window: (state, look = '') =>
      `window-${state === 'done' ? `done-${look}` : state}${suffix(shape.windows, 'rect')}`,
  };
}

/** *.meta.json of art/src/<room>, by asset id; empty when the folder is missing. */
function readMetas(artDir, roomId) {
  const dir = join(artDir, 'src', roomId);
  const metas = new Map();
  if (!existsSync(dir)) return metas;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.meta.json'))) {
    try {
      const meta = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      metas.set(meta.id ?? file.slice(0, -'.meta.json'.length), meta);
    } catch {
      // An unreadable meta is the art side's problem; the missing asset is reported by the caller.
    }
  }
  return metas;
}

/**
 * Files a recipe is built from, in slot order. Mirrors recipePartFiles in src/domain/recipe.ts
 * (tests/recipe.test.ts keeps the two in step): this script runs on plain Node and cannot import TS.
 */
export function recipeFiles(zone, recipe) {
  const files = [];
  for (const slot of zone.slots) {
    const base = recipe.parts[slot.id];
    if (base === undefined) continue;
    if (!slot.passes?.length) files.push({ slot: slot.id, pass: null, assetId: base });
    else
      for (const pass of slot.passes)
        files.push({ slot: slot.id, pass, assetId: `${base}-${pass}` });
  }
  return files;
}

/** Attachment points the glow of a lit zone reads (STYLE §13.3): [slot, point]. */
const GLOW_POINTS = [
  ['stem', 'shadeDX'],
  ['stem', 'shadeDZ'],
  ['shade', 'glowDY'],
];

/** Everything that has to hold for a recipe to assemble into one item. Returns error messages. */
function checkRecipeParts(recipe, styleKey, isPremium, room, metasInArt) {
  const errors = [];
  const at = `recipes.json: ${recipe.id}`;
  errors.push(...checkItemParts(recipe, styleKey, isPremium, room, metasInArt, at));
  // Further forms of a slot (STYLE §13.9): each one has to make the same kind of item as the
  // default form, and hand the same attachment points to the parts after it.
  const zone = room?.zones.find((z) => z.id === recipe.zoneId);
  const metas = metasInArt(recipe.roomTypeId);
  for (const [slot, forms] of Object.entries(recipe.altForms ?? {})) {
    if (!zone?.slots.some((s) => s.id === slot) || recipe.parts[slot] === undefined) {
      errors.push(`${at}: altForms: "${slot}" is not a slot of the recipe`);
      continue;
    }
    for (const form of forms) {
      const swapped = { ...recipe, parts: { ...recipe.parts, [slot]: form } };
      errors.push(
        ...checkItemParts(
          swapped,
          styleKey,
          isPremium,
          room,
          metasInArt,
          `${at} [${slot}: ${form}]`,
        ),
      );
      const main = metas.get(recipe.parts[slot])?.provides ?? {};
      const alt = metas.get(form)?.provides ?? {};
      for (const point of new Set([...Object.keys(main), ...Object.keys(alt)])) {
        if (point === 'glowDY' || main[point] === alt[point]) continue;
        errors.push(
          `${at}: form "${form}" provides ${point}=${alt[point]}, the main form ${main[point]}`,
        );
      }
    }
  }
  return errors;
}

/** One concrete item of a recipe: its files exist and fit each other. */
function checkItemParts(recipe, styleKey, isPremium, room, metasInArt, at) {
  const errors = [];
  const zone = room?.zones.find((z) => z.id === recipe.zoneId);
  if (!zone) return [`${at}: zone "${recipe.zoneId}" is not in room "${recipe.roomTypeId}"`];
  const slotIds = new Set(zone.slots.map((s) => s.id));
  for (const key of Object.keys(recipe.parts)) {
    if (!slotIds.has(key)) errors.push(`${at}: slot "${key}" is not a slot of zone ${zone.id}`);
  }
  for (const slot of zone.slots) {
    if (recipe.parts[slot.id] === undefined && !slot.optional)
      errors.push(`${at}: required slot "${slot.id}" is empty`);
  }
  const metas = metasInArt(recipe.roomTypeId);
  const found = [];
  for (const file of recipeFiles(zone, recipe)) {
    const meta = metas.get(file.assetId);
    const name = `${at}: ${file.slot}${file.pass ? `/${file.pass}` : ''} "${file.assetId}"`;
    if (!meta) {
      errors.push(`${name}: no art/src/${recipe.roomTypeId}/${file.assetId}.meta.json`);
      continue;
    }
    const wrong = [
      ['kind', meta.kind, 'part'],
      ['zone', meta.zone, recipe.zoneId],
      ['part', meta.part, file.slot],
      ['state', meta.state, 'after'],
      ['style', meta.style, styleKey],
      ['premium', meta.premium === true, isPremium],
      ['pass', meta.pass ?? null, file.pass],
    ].filter(([, actual, expected]) => actual !== expected);
    for (const [field, actual, expected] of wrong)
      errors.push(
        `${name}: meta.${field} is ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`,
      );
    if (wrong.length === 0) found.push({ ...file, meta });
  }
  // One item: every part shares the anchor cell and the layer.
  const [first] = found;
  for (const part of found) {
    if (part.meta.layer !== first.meta.layer)
      errors.push(
        `${at}: "${part.assetId}" is on layer ${part.meta.layer}, "${first.assetId}" on ${first.meta.layer}`,
      );
    if (JSON.stringify(part.meta.place) !== JSON.stringify(first.meta.place))
      errors.push(`${at}: "${part.assetId}" has another place than "${first.assetId}"`);
  }
  // The drawing order inside the item is meta.slotOrder (not the slot list): the sofa's arms wrap
  // the cushions, the curtain panel goes under the rod. It has to be unambiguous.
  const orders = found.map((f) => f.meta.slotOrder);
  if (orders.some((o) => !Number.isInteger(o)) || new Set(orders).size !== orders.length)
    errors.push(
      `${at}: slotOrder of the parts is not a set of distinct integers (${orders.join(', ')})`,
    );
  if (zone.glow) {
    for (const [slot, point] of GLOW_POINTS) {
      const part = found.find((f) => f.slot === slot);
      if (typeof part?.meta.provides?.[point] !== 'number')
        errors.push(`${at}: slot "${slot}" does not provide the glow point "${point}"`);
    }
  }
  return errors;
}

/** Ids of the four premium palettes (art/palettes/premium/*.json). */
function readPremiumPaletteIds(artDir) {
  const dir = join(artDir, 'palettes', 'premium');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')).id)
    .sort();
}

/** Reads art/palettes/<id>.json: { ad } when valid, { error } otherwise. */
function readPalette(artDir, id) {
  try {
    const file = id.startsWith('premium-')
      ? join('premium', `${id.slice('premium-'.length)}.json`)
      : `${id}.json`;
    const palette = JSON.parse(readFileSync(join(artDir, 'palettes', file), 'utf8'));
    if (palette.id !== id) return { error: `file declares id "${palette.id}"` };
    return { ad: palette.ad === true };
  } catch (error) {
    return { error: `${artDir}/palettes/${id}.json not readable (${error.code ?? error.message})` };
  }
}

/** True when every wanted room type has its own slot among the available ones. */
function fits(wanted, available) {
  const free = [...available];
  for (const type of wanted) {
    const i = free.indexOf(type);
    if (i < 0) return false;
    free.splice(i, 1);
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { errors } = validateContent();
  if (errors.length > 0) {
    for (const message of errors) console.error(`FAIL: ${message}`);
    console.error(`\n${errors.length} content error(s)`);
    process.exit(1);
  }
  console.log('content OK');
}
