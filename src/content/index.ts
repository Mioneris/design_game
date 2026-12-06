import { buildContent, type RawContent } from '../application/content';
import type { SoundsConfig } from '../application/sound-bank';
import type { FeelValues } from '../application/feel';
import type { ParcelsConfig } from '../application/parcel-kind';
import type { HubLayout, WorldThemes } from '../application/hub-layout';
import type { GameContent } from '../domain/content';
import appearance from './appearance.json';
import clients from './clients.json';
import economy from './economy.json';
import feel from './feel.json';
import houseGenerator from './house-generator.json';
import houses from './houses.json';
import sounds from './sounds.json';
import hub from './hub.json';
import worldThemes from './world-themes.json';
import parcels from './parcels.json';
import manualOrders from './orders.manual.json';
import orderTemplates from './order-templates.json';
import recipes from './recipes.json';
import rooms from './rooms.json';
import styles from './styles.json';
import variants from './variants.json';

/** All gameplay content, indexed. Texts live in i18n/*.json and are not part of this. */
export function loadGameContent(): GameContent {
  const raw: RawContent = {
    styles,
    rooms,
    recipes,
    variants,
    appearance,
    clients,
    orderTemplates,
    manualOrders,
    houses,
    houseGenerator,
    economy,
  };
  return buildContent(raw);
}

/** The sound bank (content/sounds.json, shape and files checked by tools/validate-content). */
export function loadSounds(): SoundsConfig {
  return sounds as SoundsConfig;
}

/** Packaging by zone and the layout of a parcel (content/parcels.json, checked by tools/validate-content). */
export function loadParcels(): ParcelsConfig {
  return parcels as unknown as ParcelsConfig;
}

/** Where the hub scene puts its art (content/hub.json, checked by tools/validate-content). */
export function loadHubLayout(): HubLayout {
  return { ...hub, themes: worldThemes as unknown as WorldThemes };
}

/** Starting values of the feel sliders (content/feel.json, TODO(gate)). */
export function loadFeelDefaults(): FeelValues {
  return {
    zoneHighlight: feel.zoneHighlight,
    autoAdvance: feel.autoAdvance,
    autoAdvanceDelayMs: feel.autoAdvanceDelayMs,
    reactHoldMs: feel.reactHoldMs,
    reactDurationMs: feel.reactDurationMs,
    reactScale: feel.reactScale,
    highlightPulseMs: feel.highlightPulseMs,
    zoneSilhouette: feel.zoneSilhouette,
    silhouettePulseMs: feel.silhouettePulseMs,
    silhouetteAlphaMin: feel.silhouetteAlphaMin,
    silhouetteAlphaMax: feel.silhouetteAlphaMax,
    itemAppearMs: feel.itemAppearMs,
    glowPulseMs: feel.glowPulseMs,
    swayPeriodMs: feel.swayPeriodMs,
    swayAngle: feel.swayAngle,
    cameraOverviewScale: feel.cameraOverviewScale,
    cameraMidScale: feel.cameraMidScale,
    cameraZoneScale: feel.cameraZoneScale,
    cameraFocusX: feel.cameraFocusX,
    cameraFocusY: feel.cameraFocusY,
    cameraTravelMs: feel.cameraTravelMs,
    trayRevealMs: feel.trayRevealMs,
    backdropSampleMs: feel.backdropSampleMs,
    backdropFadeMs: feel.backdropFadeMs,
    cameraFrictionPerSec: feel.cameraFrictionPerSec,
    cameraPinchGain: feel.cameraPinchGain,
    cameraWheelStep: feel.cameraWheelStep,
    dirtFadeMs: feel.dirtFadeMs,
    dirtStepFade: feel.dirtStepFade,
    cleanWaveMs: feel.cleanWaveMs,
    cleanWaveBursts: feel.cleanWaveBursts,
    deliveryInset: feel.deliveryInset,
    flickMinSpeed: feel.flickMinSpeed,
    flyMs: feel.flyMs,
    magnetScale: feel.magnetScale,
    deliveryPulseMs: feel.deliveryPulseMs,
    pickScale: feel.pickScale,
    bounceMs: feel.bounceMs,
    brushRadius: feel.brushRadius,
    stainThreshold: feel.stainThreshold,
    peelRadius: feel.peelRadius,
    peelThreshold: feel.peelThreshold,
    peelFollowHz: feel.peelFollowHz,
    peelCurlRadius: feel.peelCurlRadius,
    peelLift: feel.peelLift,
    peelFallMs: feel.peelFallMs,
    peelFallGravity: feel.peelFallGravity,
    fxShakePx: feel.fxShakePx,
    fxPulse: feel.fxPulse,
    fxPulseMs: feel.fxPulseMs,
    fxTileShards: feel.fxTileShards,
    fxPuffShare: feel.fxPuffShare,
    fxMaxBits: feel.fxMaxBits,
    fxMaxClouds: feel.fxMaxClouds,
    fxCloudsPerFrame: feel.fxCloudsPerFrame,
    furniturePickScale: feel.furniturePickScale,
    sparkCount: feel.sparkCount,
    hubZoomScale: feel.hubZoomScale,
    hubZoomMs: feel.hubZoomMs,
    hubVeilFrom: feel.hubVeilFrom,
    hubVeilMs: feel.hubVeilMs,
    hubIntroHoldMs: feel.hubIntroHoldMs,
    hubUiFadeMs: feel.hubUiFadeMs,
    hubPanMs: feel.hubPanMs,
    hubFinishedHoldMs: feel.hubFinishedHoldMs,
    roomFlightHoldMs: feel.roomFlightHoldMs,
    roomFlightRideMs: feel.roomFlightRideMs,
    hubCloudSpeed: feel.hubCloudSpeed,
    hubSmokeMs: feel.hubSmokeMs,
    hubMarkBounce: feel.hubMarkBounce,
    resultCurtainMs: feel.resultCurtainMs,
    resultStarMs: feel.resultStarMs,
    resultCoinMs: feel.resultCoinMs,
    resultFadeMs: feel.resultFadeMs,
    resultSwapMs: feel.resultSwapMs,
    resultPanelMs: feel.resultPanelMs,
    resultRibbonDelayMs: feel.resultRibbonDelayMs,
    resultRibbonMs: feel.resultRibbonMs,
    resultBubbleDelayMs: feel.resultBubbleDelayMs,
    resultBubbleMs: feel.resultBubbleMs,
    resultStarsAtMs: feel.resultStarsAtMs,
    resultEmptyStarMs: feel.resultEmptyStarMs,
    resultStarPop: feel.resultStarPop,
    resultStarWobbleDeg: feel.resultStarWobbleDeg,
    resultHopPx: feel.resultHopPx,
    resultHopMs: feel.resultHopMs,
    resultRingMs: feel.resultRingMs,
    resultSparkMs: feel.resultSparkMs,
    resultRaysMs: feel.resultRaysMs,
    resultConfettiCount: feel.resultConfettiCount,
    resultConfettiMs: feel.resultConfettiMs,
    resultConfettiSpreadMs: feel.resultConfettiSpreadMs,
    resultPlaqueMs: feel.resultPlaqueMs,
    resultInfoMs: feel.resultInfoMs,
    resultZonesDelayMs: feel.resultZonesDelayMs,
    resultDoubleDelayMs: feel.resultDoubleDelayMs,
    resultOfferDelayMs: feel.resultOfferDelayMs,
    resultCoinStepMs: feel.resultCoinStepMs,
    resultMaxCoins: feel.resultMaxCoins,
    resultIdleDelayMs: feel.resultIdleDelayMs,
    resultPulsePeriodMs: feel.resultPulsePeriodMs,
    resultPulseScale: feel.resultPulseScale,
    resultRaysSwayDeg: feel.resultRaysSwayDeg,
    resultRaysSwayMs: feel.resultRaysSwayMs,
    resultGlintPeriodMs: feel.resultGlintPeriodMs,
    resultChipMs: feel.resultChipMs,
    tutorialDelayMs: feel.tutorialDelayMs,
    tutorialIdleMs: feel.tutorialIdleMs,
    tutorialTapMs: feel.tutorialTapMs,
    parcelsInOrder: feel.parcelsInOrder,
    parcelsInCatalog: feel.parcelsInCatalog,
    parcelFallMs: feel.parcelFallMs,
    parcelFallHeight: feel.parcelFallHeight,
    parcelBounceHeight: feel.parcelBounceHeight,
    parcelBounceMs: feel.parcelBounceMs,
    parcelOpenMs: feel.parcelOpenMs,
    parcelAutoOpenMs: feel.parcelAutoOpenMs,
    parcelPopMs: feel.parcelPopMs,
    parcelBubbleOpenMs: feel.parcelBubbleOpenMs,
    parcelStowMs: feel.parcelStowMs,
    themeGiftGesture: feel.themeGiftGesture,
    themeGiftRibbonPull: feel.themeGiftRibbonPull,
    giftSheetMs: feel.giftSheetMs,
    giftSparkBursts: feel.giftSparkBursts,
    giftRevealMs: feel.giftRevealMs,
    giftHopHeight: feel.giftHopHeight,
    giftGlowMs: feel.giftGlowMs,
    giftRevealBursts: feel.giftRevealBursts,
    surfaceSwapMs: feel.surfaceSwapMs,
    adNoticeMs: feel.adNoticeMs,
    autoCleanShowMs: feel.autoCleanShowMs,
    autoCleanPopMs: feel.autoCleanPopMs,
    autoCleanPulseMs: feel.autoCleanPulseMs,
    autoCleanWaveMs: feel.autoCleanWaveMs,
    houseBannerMs: feel.houseBannerMs,
    themeDriftMs: feel.themeDriftMs,
    themeDriftPx: feel.themeDriftPx,
    themeTwinkleMs: feel.themeTwinkleMs,
    themePulseMs: feel.themePulseMs,
    themePulseShare: feel.themePulseShare,
    themeBatMs: feel.themeBatMs,
    themeBatPx: feel.themeBatPx,
    themeGhostMs: feel.themeGhostMs,
    themeHopMs: feel.themeHopMs,
    themeHopPx: feel.themeHopPx,
    themeSwayMs: feel.themeSwayMs,
    themeSwayDeg: feel.themeSwayDeg,
    themeFloatMs: feel.themeFloatMs,
    themeFloatPx: feel.themeFloatPx,
    themeMeteorMs: feel.themeMeteorMs,
    themeFlakeMs: feel.themeFlakeMs,
    themePetalMs: feel.themePetalMs,
    themeLidFlyMs: feel.themeLidFlyMs,
    themeWaveMs: feel.themeWaveMs,
    themeSwitchMs: feel.themeSwitchMs,
    themeSparkBursts: feel.themeSparkBursts,
    unloadClosedRoom: feel.unloadClosedRoom,
    snapshotPreview: feel.snapshotPreview,
  };
}
