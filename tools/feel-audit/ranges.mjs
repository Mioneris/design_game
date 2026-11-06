// Ranges of docs/FEEL.md as data: which row of the table each key of src/content/feel.json answers to.
// `row` is the row of FEEL.md, `how` is "named" when FEEL.md names the key and "analog" when the key is
// of the same kind as the row (an assignment by Claude); keys without a row are listed in NO_ROW.

/** @type {Record<string, { min: number, max: number }>} */
export const ROWS = {
  'Отклик на касание': { min: 100, max: 250 },
  'Появление и исчезновение': { min: 200, max: 300 },
  Кроссфейд: { min: 250, max: 400 },
  'Сдвиг камеры или элемента': { min: 350, max: 600 },
  'Падение посылки или предмета': { min: 500, max: 800 },
  'Отскок посылки': { min: 200, max: 350 },
  'Автораскрытие посылки': { min: 300, max: 500 },
  'Элемент награды': { min: 300, max: 700 },
  'Волна света, шторка': { min: 800, max: 1500 },
  'Переход сцен': { min: 700, max: 1500 },
  'Баннер и заметка': { min: 1500, max: 3000 },
  'Пауза до подсказки': { min: 2000, max: 4000 },
  'Фоновый период': { min: 2000, max: 20000 },
  'Качание, градусы': { min: 0, max: 5 },
  'Подскок, px': { min: 0, max: 16 },
  'Одна протяжка, px': { min: 40, max: 80 },
  'Радиус кисти, px': { min: 12, max: 24 },
  'Порог завершения': { min: 0.75, max: 0.9 },
};

/** @type {Record<string, [row: string, how: 'named' | 'analog']>} */
export const KEYS = {
  reactDurationMs: ['Отклик на касание', 'named'],
  bounceMs: ['Отклик на касание', 'named'],
  fxPulseMs: ['Отклик на касание', 'named'],
  parcelPopMs: ['Отклик на касание', 'analog'],
  resultChipMs: ['Отклик на касание', 'analog'],
  itemAppearMs: ['Появление и исчезновение', 'named'],
  giftSheetMs: ['Появление и исчезновение', 'named'],
  hubUiFadeMs: ['Появление и исчезновение', 'named'],
  resultFadeMs: ['Появление и исчезновение', 'named'],
  dirtFadeMs: ['Появление и исчезновение', 'named'],
  trayRevealMs: ['Появление и исчезновение', 'analog'],
  resultPanelMs: ['Появление и исчезновение', 'analog'],
  resultPlaqueMs: ['Появление и исчезновение', 'analog'],
  resultInfoMs: ['Появление и исчезновение', 'analog'],
  hubVeilMs: ['Появление и исчезновение', 'analog'],
  surfaceSwapMs: ['Кроссфейд', 'named'],
  resultSwapMs: ['Кроссфейд', 'named'],
  backdropFadeMs: ['Кроссфейд', 'analog'],
  cameraTravelMs: ['Сдвиг камеры или элемента', 'named'],
  themeLidFlyMs: ['Сдвиг камеры или элемента', 'named'],
  flyMs: ['Сдвиг камеры или элемента', 'named'],
  parcelStowMs: ['Сдвиг камеры или элемента', 'analog'],
  parcelFallMs: ['Падение посылки или предмета', 'named'],
  peelFallMs: ['Падение посылки или предмета', 'analog'],
  parcelBounceMs: ['Отскок посылки', 'named'],
  parcelAutoOpenMs: ['Автораскрытие посылки', 'named'],
  parcelOpenMs: ['Автораскрытие посылки', 'analog'],
  parcelBubbleOpenMs: ['Автораскрытие посылки', 'analog'],
  resultStarMs: ['Элемент награды', 'named'],
  resultCoinMs: ['Элемент награды', 'named'],
  resultRingMs: ['Элемент награды', 'analog'],
  resultSparkMs: ['Элемент награды', 'analog'],
  giftRevealMs: ['Элемент награды', 'analog'],
  themeWaveMs: ['Волна света, шторка', 'named'],
  resultCurtainMs: ['Волна света, шторка', 'named'],
  cleanWaveMs: ['Волна света, шторка', 'named'],
  themeSwitchMs: ['Волна света, шторка', 'analog'],
  hubZoomMs: ['Переход сцен', 'named'],
  hubPanMs: ['Переход сцен', 'named'],
  roomFlightRideMs: ['Переход сцен', 'named'],
  adNoticeMs: ['Баннер и заметка', 'named'],
  autoCleanPopMs: ['Появление и исчезновение', 'analog'],
  autoCleanPulseMs: ['Фоновый период', 'analog'],
  autoCleanWaveMs: ['Волна света, шторка', 'named'],
  houseBannerMs: ['Баннер и заметка', 'named'],
  tutorialIdleMs: ['Пауза до подсказки', 'named'],
  swayPeriodMs: ['Фоновый период', 'named'],
  glowPulseMs: ['Фоновый период', 'analog'],
  themeDriftMs: ['Фоновый период', 'named'],
  themeTwinkleMs: ['Фоновый период', 'named'],
  themePulseMs: ['Фоновый период', 'named'],
  themeBatMs: ['Фоновый период', 'named'],
  themeGhostMs: ['Фоновый период', 'named'],
  themeHopMs: ['Фоновый период', 'named'],
  themeSwayMs: ['Фоновый период', 'named'],
  themeFloatMs: ['Фоновый период', 'named'],
  themeMeteorMs: ['Фоновый период', 'named'],
  themeFlakeMs: ['Фоновый период', 'named'],
  themePetalMs: ['Фоновый период', 'named'],
  resultPulsePeriodMs: ['Фоновый период', 'analog'],
  resultRaysSwayMs: ['Фоновый период', 'analog'],
  resultGlintPeriodMs: ['Фоновый период', 'analog'],
  silhouettePulseMs: ['Фоновый период', 'analog'],
  swayAngle: ['Качание, градусы', 'named'],
  themeSwayDeg: ['Качание, градусы', 'named'],
  resultRaysSwayDeg: ['Качание, градусы', 'analog'],
  themeHopPx: ['Подскок, px', 'named'],
  themeFloatPx: ['Подскок, px', 'named'],
  themeDriftPx: ['Подскок, px', 'analog'],
  hubMarkBounce: ['Подскок, px', 'analog'],
  resultHopPx: ['Подскок, px', 'analog'],
  giftHopHeight: ['Подскок, px', 'analog'],
  parcelBounceHeight: ['Подскок, px', 'analog'],
  themeGiftRibbonPull: ['Одна протяжка, px', 'named'],
  brushRadius: ['Радиус кисти, px', 'named'],
  peelRadius: ['Радиус кисти, px', 'named'],
  stainThreshold: ['Порог завершения', 'named'],
  peelThreshold: ['Порог завершения', 'named'],
};

/**
 * Values fixed by an approved reference (the HQ's etalon, approved by Ильяс): they are checked against the
 * etalon, not moved into a FEEL.md row "by analogy" (FEEL.md, rule 1: a reason to stay outside). The
 * result screen, art/STYLE.md §18.4 (approved 29.10.2026): an empty star is a quiet beat, shorter than a
 * reward on purpose; the wobble is a one-shot damped shake, not a background loop.
 * @type {Record<string, { value: number, source: string }>}
 */
export const ETALON = {
  resultBubbleMs: { value: 200, source: 'STYLE §18.4: перекрёстное проявление пузыря 200 мс' },
  resultEmptyStarMs: { value: 220, source: 'STYLE §18.4: пустая звезда 220 мс' },
  resultStarWobbleDeg: {
    value: 6,
    source: 'STYLE §18.4: затухающее покачивание ±6° (разовое, не фоновое)',
  },
  resultRibbonMs: { value: 340, source: 'STYLE §18.4: лента 80–420 мс' },
  resultRaysMs: { value: 260, source: 'STYLE §18.4: лучи +150…410 мс' },
  resultHopMs: { value: 260, source: 'STYLE §18.4: портрет подпрыгивает 260 мс' },
  resultConfettiMs: { value: 850, source: 'STYLE §18.4: конфетти 850 мс каждое' },
};

/** Keys with no row in FEEL.md: why. Anything not here and not in KEYS is reported as "нет строки". */
export const NO_ROW = {
  boolean: 'флаг, не число',
  scale: 'масштаб или множитель, диапазона в FEEL.md нет',
  count: 'количество, диапазона в FEEL.md нет',
  geometry: 'координаты и размеры в base px, не ощущение жеста',
  hold: 'пауза между событиями, FEEL.md не задаёт',
  beat: 'ритм одного удара эффекта (доли такта), строки нет',
  physics: 'физика, строки нет',
};

/** @param {string} key @param {unknown} value */
export function classify(key, value) {
  if (typeof value === 'boolean') return { kind: 'boolean' };
  if (typeof value !== 'number') return { kind: 'skip' };
  const etalon = ETALON[key];
  if (etalon) return { kind: 'etalon', ...etalon, inside: value === etalon.value };
  const entry = KEYS[key];
  if (!entry) return { kind: 'norow' };
  const [row, how] = entry;
  const { min, max } = ROWS[row];
  return { kind: 'row', row, how, min, max, inside: value >= min && value <= max };
}
