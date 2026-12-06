import { describe, expect, it } from 'vitest';
import { FEEL_RANGES, FeelSettings, type FeelValues } from '../src/application/feel';
import { describeRoom, nextEmptyZone, trayVisibleOf } from '../src/application/room-view';
import { Catalog } from '../src/domain/catalog';
import { orderId, roomTypeId, type ZoneId } from '../src/domain/ids';
import type { Order } from '../src/domain/order';
import { OrderSession } from '../src/domain/order-session';
import { C, S, SL, Z, premiumId, testContent, V } from './helpers/content';

const content = testContent();
const slot = SL('h1/r1');

function order(patch: Partial<Order> = {}): Order {
  return {
    id: orderId('o1'),
    clientId: C('ann'),
    guestSeed: null,
    rooms: [{ id: slot, roomTypeId: roomTypeId('r1'), wishStyleId: S('a') }],
    basePayout: 100,
    trialStyleId: null,
    seed: 77,
    ...patch,
  };
}

function cleanSession(o: Order = order()) {
  const session = OrderSession.start(o, content);
  for (const room of session.rooms) {
    for (const task of room.tasks) session.reportCleaning(room.slotId, task.id, 1);
  }
  return session;
}

const view = (session: OrderSession, catalog = Catalog.initial(content)) =>
  describeRoom(session, slot, catalog, content);

describe('describeRoom', () => {
  it('lists the zones in room order with the standard variants first and the premium one last', () => {
    const v = view(cleanSession());
    expect(v.zones.map((z) => z.zoneId)).toEqual(['z1', 'z2', 'z3']);
    // The premium card has no look before its ad.
    expect(v.zones[0]?.options.map((o) => o.variantId)).toEqual([
      'r1/z1_a',
      'r1/z1_b',
      'r1/z1_c',
      null,
    ]);
    expect(v.total).toBe(3);
    expect(v.chosen).toBe(0);
    expect(v.mood).toBe('neutral');
    expect(v.canFinish).toBe(false);
    expect(v.isCleaned).toBe(true);
  });

  it('classifies the cards: open, closed, trial and premium (before and after the ad)', () => {
    const catalog = Catalog.initial(content);
    const plain = view(cleanSession(), catalog);
    expect(plain.zones[0]?.options.map((o) => o.kind)).toEqual([
      'open',
      'locked',
      'locked',
      'premium-ad',
    ]);

    const trial = view(cleanSession(order({ trialStyleId: S('b') })), catalog);
    expect(trial.zones[0]?.options.map((o) => o.kind)).toEqual([
      'open',
      'trial',
      'locked',
      'premium-ad',
    ]);

    const session = cleanSession();
    session.grantPremium(premiumId('r1', 'z1', 'a'));
    const granted = view(session, catalog);
    expect(granted.zones[0]?.options[3]?.kind).toBe('premium-ready');
    expect(granted.zones[0]?.options[3]?.variantId).toBe(premiumId('r1', 'z1', 'a'));
    // The grant is per zone: the premium card of another zone stays behind the ad.
    expect(granted.zones[1]?.options[3]?.kind).toBe('premium-ad');
  });

  it('turns the premium card into a gift once an ad was watched, until a look is chosen', () => {
    const catalog = Catalog.initial(content);
    const session = cleanSession();
    const gift = session.openGift(slot, Z('z1'), []);
    const card = view(session, catalog).zones[0]?.options[3];
    expect(card).toMatchObject({ kind: 'premium-gift', variantId: null, selected: false });
    // The gift belongs to its zone: the next zone's card still waits for its ad.
    expect(view(session, catalog).zones[1]?.options[3]?.kind).toBe('premium-ad');
    session.chooseGift(slot, Z('z1'), gift.options[0]!);
    expect(view(session, catalog).zones[0]?.options[3]).toMatchObject({
      kind: 'premium-ready',
      variantId: gift.options[0],
    });
  });

  it('keeps an unlocked premium open for the rest of the order, also after a pick elsewhere', () => {
    const catalog = Catalog.initial(content);
    const session = cleanSession();
    session.grantPremium(premiumId('r1', 'z1', 'a'));
    session.selectVariant(slot, premiumId('r1', 'z1', 'a'), catalog);
    session.selectVariant(slot, V('r1/z2_a'), catalog);
    session.selectVariant(slot, V('r1/z1_a'), catalog);
    expect(view(session, catalog).zones[0]?.options[3]?.kind).toBe('premium-ready');
  });

  it('counts the chosen zones, marks the selected card and follows the mood', () => {
    const catalog = Catalog.initial(content);
    const session = cleanSession();
    session.selectVariant(slot, V('r1/z2_a'), catalog);
    const v = view(session, catalog);
    expect(v.chosen).toBe(1);
    expect(v.zones[1]?.selectedVariantId).toBe('r1/z2_a');
    expect(v.zones[1]?.options.map((o) => o.selected)).toEqual([true, false, false, false]);
    expect(v.mood).toBe('happy');
  });

  it('enables "Done" once every zone has a variant', () => {
    const catalog = Catalog.initial(content);
    const session = cleanSession();
    for (const z of ['z1', 'z2']) session.selectVariant(slot, V(`r1/${z}_a`), catalog);
    expect(view(session, catalog).canFinish).toBe(false);
    session.selectVariant(slot, V('r1/z3_a'), catalog);
    expect(view(session, catalog).canFinish).toBe(true);
  });

  it('shows the dirty room as not cleaned', () => {
    expect(view(OrderSession.start(order(), content)).isCleaned).toBe(false);
  });

  it('fixes the camera on the overview while the room is dirty and frees it once it is clean', () => {
    const session = OrderSession.start(order(), content);
    expect(view(session).cameraMode).toBe('fixed');
    for (const room of session.rooms) {
      for (const task of room.tasks) session.reportCleaning(room.slotId, task.id, 1);
    }
    expect(view(session).cameraMode).toBe('free');
  });

  it('hides the tray while the room is dirty and brings it once it is clean', () => {
    const session = OrderSession.start(order(), content);
    const slot = session.rooms[0]!.slotId;
    const total = session.rooms[0]!.tasks.length;
    expect(view(session).trayVisible).toBe(false);
    expect(view(session)).toMatchObject({ tasksDone: 0, tasksTotal: total });
    const [first, ...rest] = session.rooms[0]!.tasks;
    session.reportCleaning(slot, first!.id, 1);
    expect(view(session)).toMatchObject({ trayVisible: false, tasksDone: 1, tasksTotal: total });
    for (const task of rest) session.reportCleaning(slot, task.id, 1);
    expect(view(session)).toMatchObject({ trayVisible: true, tasksDone: total, tasksTotal: total });
  });

  it('decides the tray from the cleaned state alone, so a save made mid-cleaning has none', () => {
    expect(trayVisibleOf(false)).toBe(false);
    expect(trayVisibleOf(true)).toBe(true);
  });

  it('gives a generated guest its own look and name key', () => {
    const guest = order({ clientId: C('guest_3'), guestSeed: 4242 });
    const v = view(cleanSession(guest));
    expect(v.clientNameKey).toMatch(/^guest\.name\./);
    expect(v.portrait.skin).toBeTruthy();
  });
});

describe('nextEmptyZone (auto-advance)', () => {
  const pick = (zones: string[]) => {
    const catalog = Catalog.initial(content);
    const session = cleanSession();
    for (const z of zones) session.selectVariant(slot, V(`r1/${z}_a`), catalog);
    return view(session, catalog);
  };
  const z = (id: string) => id as ZoneId;

  it('goes to the next zone that has no variant yet', () => {
    expect(nextEmptyZone(pick(['z1']), z('z1'))).toBe('z2');
    expect(nextEmptyZone(pick(['z1', 'z2']), z('z2'))).toBe('z3');
  });

  it('skips the filled zones and wraps round to the start', () => {
    expect(nextEmptyZone(pick(['z1', 'z2']), z('z1'))).toBe('z3');
    expect(nextEmptyZone(pick(['z2', 'z3']), z('z3'))).toBe('z1');
  });

  it('has nowhere to go when every zone is filled', () => {
    expect(nextEmptyZone(pick(['z1', 'z2', 'z3']), z('z3'))).toBeNull();
  });
});

describe('RoomView.tasks', () => {
  it('lists the dirt of the room with its progress', () => {
    const session = OrderSession.start(order(), content);
    const room = session.room(slot);
    const first = room.tasks[0]!;
    const listed = view(session).tasks;
    expect(listed.map((t) => t.id)).toEqual(room.tasks.map((t) => t.id));
    expect(listed[0]).toEqual({
      id: first.id,
      kind: first.kind,
      u: first.u,
      v: first.v,
      done: false,
      progress: 0,
      completeAt: first.completeAt,
    });
    session.reportCleaning(slot, first.id, 1);
    expect(view(session).tasks[0]).toMatchObject({ done: true, progress: 1 });
  });
});

describe('FeelSettings', () => {
  const defaults: FeelValues = {
    zoneHighlight: false,
    autoAdvance: true,
    autoAdvanceDelayMs: 500,
    reactHoldMs: 1500,
    reactDurationMs: 260,
    reactScale: 1.12,
    highlightPulseMs: 700,
    zoneSilhouette: true,
    silhouettePulseMs: 2000,
    silhouetteAlphaMin: 0.25,
    silhouetteAlphaMax: 0.6,
    itemAppearMs: 220,
    glowPulseMs: 3600,
    swayPeriodMs: 5000,
    swayAngle: 1.5,
    cameraOverviewScale: 1.35,
    cameraMidScale: 1.6,
    cameraZoneScale: 1.8,
    cameraFocusX: 180,
    cameraFocusY: 290,
    cameraTravelMs: 450,
    trayRevealMs: 250,
    backdropSampleMs: 250,
    backdropFadeMs: 350,
    cameraFrictionPerSec: 6,
    cameraPinchGain: 1,
    cameraWheelStep: 0.15,
    dirtFadeMs: 300,
    dirtStepFade: 0.75,
    cleanWaveMs: 1000,
    cleanWaveBursts: 14,
    deliveryInset: 12,
    flickMinSpeed: 1100,
    flyMs: 350,
    magnetScale: 1.12,
    deliveryPulseMs: 900,
    pickScale: 1.1,
    bounceMs: 220,
    brushRadius: 12,
    stainThreshold: 0.85,
    peelRadius: 16,
    peelThreshold: 0.85,
    peelFollowHz: 7,
    peelCurlRadius: 9,
    peelLift: 0.7,
    peelFallMs: 850,
    peelFallGravity: 2300,
    fxShakePx: 0.8,
    fxPulse: 0.03,
    fxPulseMs: 140,
    fxTileShards: 4,
    fxPuffShare: 0.5,
    fxMaxBits: 36,
    fxMaxClouds: 10,
    fxCloudsPerFrame: 2,
    furniturePickScale: 0.8,
    sparkCount: 14,
    hubZoomScale: 3,
    hubZoomMs: 750,
    hubVeilFrom: 0.55,
    hubVeilMs: 450,
    hubIntroHoldMs: 700,
    hubUiFadeMs: 250,
    hubPanMs: 1100,
    hubFinishedHoldMs: 900,
    roomFlightHoldMs: 500,
    roomFlightRideMs: 1000,
    hubCloudSpeed: 5,
    hubSmokeMs: 2800,
    hubMarkBounce: 3,
    resultCurtainMs: 1400,
    resultStarMs: 350,
    resultCoinMs: 650,
    resultFadeMs: 250,
    resultSwapMs: 400,
    resultPanelMs: 250,
    resultRibbonDelayMs: 80,
    resultRibbonMs: 340,
    resultBubbleDelayMs: 150,
    resultBubbleMs: 200,
    resultStarsAtMs: 250,
    resultEmptyStarMs: 220,
    resultStarPop: 1.9,
    resultStarWobbleDeg: 6,
    resultHopPx: 5,
    resultHopMs: 260,
    resultRingMs: 330,
    resultSparkMs: 360,
    resultRaysMs: 260,
    resultConfettiCount: 26,
    resultConfettiMs: 850,
    resultConfettiSpreadMs: 260,
    resultPlaqueMs: 260,
    resultInfoMs: 240,
    resultZonesDelayMs: 60,
    resultDoubleDelayMs: 70,
    resultOfferDelayMs: 130,
    resultCoinStepMs: 55,
    resultMaxCoins: 12,
    resultIdleDelayMs: 800,
    resultPulsePeriodMs: 3000,
    resultPulseScale: 1.05,
    resultRaysSwayDeg: 4,
    resultRaysSwayMs: 4000,
    resultGlintPeriodMs: 2700,
    resultChipMs: 200,
    tutorialDelayMs: 600,
    tutorialIdleMs: 2500,
    tutorialTapMs: 1400,
    themeGiftGesture: true,
    themeGiftRibbonPull: 44,
    giftSheetMs: 260,
    giftSparkBursts: 3,
    giftRevealMs: 700,
    giftHopHeight: 14,
    giftGlowMs: 900,
    giftRevealBursts: 3,
    surfaceSwapMs: 350,
    adNoticeMs: 2400,
    autoCleanShowMs: 20000,
    autoCleanPopMs: 220,
    autoCleanPulseMs: 6000,
    autoCleanWaveMs: 1500,
    houseBannerMs: 1600,
    unloadClosedRoom: false,
    parcelsInOrder: true,
    parcelsInCatalog: true,
    parcelFallMs: 700,
    parcelFallHeight: 150,
    parcelBounceHeight: 14,
    parcelBounceMs: 260,
    parcelOpenMs: 280,
    parcelAutoOpenMs: 400,
    parcelPopMs: 120,
    parcelBubbleOpenMs: 400,
    parcelStowMs: 480,
    themeDriftMs: 18000,
    themeDriftPx: 16,
    themeTwinkleMs: 2200,
    themePulseMs: 4000,
    themePulseShare: 0.07,
    themeBatMs: 7000,
    themeBatPx: 50,
    themeGhostMs: 3200,
    themeHopMs: 2600,
    themeHopPx: 7,
    themeSwayMs: 3200,
    themeSwayDeg: 4,
    themeFloatMs: 3000,
    themeFloatPx: 14,
    themeMeteorMs: 6000,
    themeFlakeMs: 9000,
    themePetalMs: 11000,
    themeLidFlyMs: 450,
    themeWaveMs: 1100,
    themeSwitchMs: 800,
    themeSparkBursts: 4,
    snapshotPreview: false,
  };

  it('starts from the defaults, clamps numbers to the slider range and tells the listeners', () => {
    const feel = new FeelSettings(defaults);
    const seen: string[] = [];
    feel.subscribe((key) => seen.push(key));
    expect(feel.get('swayAngle')).toBe(1.5);
    feel.set('swayAngle', 99);
    expect(feel.get('swayAngle')).toBe(FEEL_RANGES.swayAngle.max);
    feel.set('swayAngle', FEEL_RANGES.swayAngle.max); // unchanged: silent
    feel.set('autoAdvance', false);
    expect(feel.get('autoAdvance')).toBe(false);
    expect(seen).toEqual(['swayAngle', 'autoAdvance']);
  });

  it('keeps the defaults of feel.json inside the slider ranges', async () => {
    const { loadFeelDefaults } = await import('../src/content');
    const values = loadFeelDefaults();
    for (const [key, range] of Object.entries(FEEL_RANGES)) {
      const value = values[key as keyof FeelValues] as number;
      expect(value, key).toBeGreaterThanOrEqual(range.min);
      expect(value, key).toBeLessThanOrEqual(range.max);
    }
  });
});
