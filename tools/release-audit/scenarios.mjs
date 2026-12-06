// Scenarios of the release audit (R5, Р3). Each opens the shipped build on the mock Bridge and
// returns result rows (matrix item → check → result) and the screenshots it took.
import { sleep } from '../feel-audit/browser.mjs';
import * as S from '../feel-audit/states.mjs';
import {
  SILENCE,
  SOUND,
  describeFrame,
  frame,
  frameProblems,
  row,
  beyondProblems,
  hitsOutsideFrame,
  tapBase,
  tapUntil,
  waitAdClosed,
  waitAdOpen,
  waitSound,
} from './checks.mjs';
import {
  counters,
  loudness,
  openRelease,
  platformStorage,
  progress,
  reloadRelease,
  sceneStates,
} from './harness.mjs';

const roomFinished = (game) =>
  game.page.evaluate(() => window.__audit.game.scene.getScene('Room').finished === true);
export const adsAsked = (game, kind) =>
  game.page.evaluate((k) => window.__audit.bridge.ads.filter((a) => a.kind === k).length, kind);
const panelOpen = (game, key) =>
  game.page.evaluate((k) => Boolean(window.__audit.game.scene.getScene(k).settingsPanel), key);
const soundSetting = (game) => game.page.evaluate(() => window.roomFlip.session.settings.sound);

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fmt = (level) => level.toExponential(1);
/** The gear of the settings (hub and room, layout.ts). */
const GEAR = { x: 338, y: 26 };
/** The sound switch of the settings panel (settings-panel.ts). */
const SOUND_CHOICE = { x: 214, y: 249 };

/** game_ready has come, no camera fade or flash runs, and the page had time to follow the frame. */
async function settle(game) {
  await game.page.waitForFunction(
    () => window.__audit.bridge.messages.some((m) => m.message === 'game_ready'),
    null,
    { timeout: 90000 },
  );
  await game.page.waitForFunction(
    () =>
      window.__audit.game.scene
        .getScenes(true)
        .every(
          (s) => !s.cameras.main.fadeEffect.isRunning && !s.cameras.main.flashEffect.isRunning,
        ),
    null,
    { timeout: 30000 },
  );
  await sleep(4000);
}

/** Rows every page owes at its end: storage, requests, console (3.2.1, 1.3/YouTube, 1.6). */
export async function pageRows(game, where) {
  const c = await counters(game);
  return [
    row(
      '3.2.1 хранилище',
      `${where}: вызовы localStorage, sessionStorage, IndexedDB, document.cookie`,
      c.forbidden.length === 0,
      c.forbidden.length ? c.forbidden.map((f) => `${f.what} @ ${f.at}`).join('; ') : '0 вызовов',
    ),
    row(
      'YouTube: внешние вызовы',
      `${where}: запросы за пределы origin`,
      game.outside.length === 0,
      game.outside.length ? game.outside.join(', ') : '0 запросов',
    ),
    row(
      '1.6 ошибки',
      `${where}: console.error и pageerror`,
      game.errors.length === 0,
      game.errors.length ? game.errors.slice(0, 5).join(' | ') : '0',
    ),
  ];
}

/** game_ready: exactly once over the page's life, after the first frame, with the game on screen. */
async function gameReadyRows(game, where) {
  const { messages } = await counters(game);
  const ready = messages.filter((m) => m.message === 'game_ready');
  const first = ready[0];
  const ok =
    ready.length === 1 &&
    first.firstDrawAt !== null &&
    first.at > first.firstDrawAt &&
    !first.splashShown &&
    first.scenes?.length > 0 &&
    first.scenes.every((key) => ['Hub', 'Room'].includes(key));
  return row(
    'S6 game_ready',
    `${where}: ровно один раз, после первого кадра, не на экране загрузки`,
    ok,
    first
      ? `${ready.length} раз; первый кадр ${first.firstDrawAt?.toFixed(0)} мс, заставка снята ${first.splashGoneAt?.toFixed(0)} мс, game_ready ${first.at.toFixed(0)} мс; сцены: ${first.scenes?.join(', ')}`
      : 'не пришёл',
  );
}

async function turn(game, size, label, rows, shots, shotDir) {
  await game.page.setViewportSize(size);
  await sleep(1500);
  const f = await frame(game);
  const problems = frameProblems(f);
  rows.push(
    row(
      '1.4.1.3 / 1.5.1–2 поворот',
      `${label}: ${size.width}×${size.height}`,
      problems.length === 0,
      `${describeFrame(f)}${problems.length ? `: ${problems.join('; ')}` : ', без искажений и прокрутки'}`,
    ),
  );
  const path = `${shotDir}/turn-${size.width}x${size.height}.png`;
  await game.page.screenshot({ path });
  shots.push({ path, caption: `${label}: ${size.width}×${size.height}` });
}

/**
 * First launch on a phone: game_ready, the platform's pause, the page hidden, turning the phone
 * and a reload in the middle of the order.
 */
export async function phoneLifecycle(browser, url, shotDir) {
  const rows = [];
  const shots = [];
  const viewport = { width: 360, height: 640 };
  const game = await openRelease(browser, url, { viewport, touch: true });
  await S.waitOrder(game);
  await sleep(5000);
  rows.push(await gameReadyRows(game, '360×640, первый запуск'));
  const f0 = await frame(game);
  const p0 = frameProblems(f0);
  rows.push(
    row(
      '1.4.1.1 полный экран',
      '360×640: кадр на весь экран',
      p0.length === 0,
      `${describeFrame(f0)}${p0.length ? `: ${p0.join('; ')}` : ''}`,
    ),
  );

  const base = await loudness(game, 1500);
  rows.push(
    row(
      '3.3.1 звук есть',
      'музыка и эффекты слышны на старте (уровень на выходе)',
      base >= SOUND,
      `RMS ${fmt(base)}`,
    ),
  );

  // The platform pauses (an ad of its own, the tab in the background): scenes and sound stop.
  const before = await progress(game);
  await game.page.evaluate(() => window.__audit.control.setPaused(true));
  await sleep(500);
  const pausedLevel = await loudness(game, 1200);
  const pausedScenes = await sceneStates(game);
  await game.page.evaluate(() => window.__audit.control.setPaused(false));
  const resumedLevel = await waitSound(game);
  const resumedScenes = await sceneStates(game);
  rows.push(
    row(
      'S5 / 2.1.6 пауза Bridge',
      'pause_state_changed(true): сцены на паузе, тишина; (false): всё идёт, звук вернулся',
      pausedScenes.every((s) => s.paused) &&
        pausedLevel < SILENCE &&
        resumedScenes.every((s) => !s.paused) &&
        resumedLevel >= SOUND &&
        same(before, await progress(game)),
      `на паузе: ${pausedScenes.map((s) => `${s.key}${s.paused ? ' пауза' : ' идёт'}`).join(', ')}, RMS ${fmt(pausedLevel)}; после: RMS ${fmt(resumedLevel)}, прогресс тот же`,
    ),
  );

  // The page goes to the background: the save is written at once, the sound stops; Bridge itself
  // reports the pause as well (docs/PLAYABLES.md Б.4), the mock does the same.
  // Part of a stain rubbed off: progress the autosave skips (only a finished task is written at
  // once), so hiding the page is what must write it (page-lifecycle.ts).
  await game.page.evaluate(() => {
    const s = window.roomFlip.session;
    const slot = s.activeOrder.activeSlot;
    const stain = s.roomView(slot).tasks.find((t) => t.kind === 'stain' && !t.done);
    s.reportCleaning(slot, stain.id, 0.3);
  });
  await sleep(300);
  const writesBefore = (await counters(game)).storage.set;
  await game.page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    window.__audit.control.setPaused(true);
  });
  await sleep(500);
  const hiddenLevel = await loudness(game, 1000);
  const writesHidden = (await counters(game)).storage.set;
  const hiddenProgress = await progress(game);
  await game.page.evaluate(() => {
    delete document.visibilityState;
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    window.__audit.control.setPaused(false);
  });
  const backLevel = await waitSound(game);
  rows.push(
    row(
      '3.3.5 сворачивание',
      'частично стёртое пятно, visibilitychange → hidden: сейв записан сразу, тишина; visible: звук и прогресс на месте',
      writesHidden > writesBefore &&
        hiddenLevel < SILENCE &&
        backLevel >= SOUND &&
        same(hiddenProgress, await progress(game)),
      `записей storage.set: ${writesBefore} → ${writesHidden}; скрыта: RMS ${fmt(hiddenLevel)}; вернулась: RMS ${fmt(backLevel)}`,
    ),
  );

  // Turning the phone there and back.
  const beforeTurn = await progress(game);
  await turn(game, { width: 640, height: 360 }, 'поворот в ландшафт', rows, shots, shotDir);
  await turn(game, viewport, 'обратно в портрет', rows, shots, shotDir);
  const afterTurn = await progress(game);
  rows.push(
    row(
      '1.4.1.4 / 3.2.3 поворот',
      '360×640 → 640×360 → 360×640: прогресс заказа не потерян',
      same(beforeTurn, afterTurn),
      same(beforeTurn, afterTurn)
        ? 'прогресс тот же'
        : `было ${JSON.stringify(beforeTurn)}, стало ${JSON.stringify(afterTurn)}`,
    ),
  );

  // A reload in the middle of the order: the cleaning done and three looks chosen.
  await S.cleanAll(game);
  await game.page.evaluate(() => {
    const s = window.roomFlip.session;
    const slot = s.activeOrder.activeSlot;
    for (const z of s.roomView(slot).zones.slice(0, 3)) {
      const o = z.options.find((o) => o.kind === 'open');
      if (o) s.selectVariant(slot, o.variantId);
    }
  });
  await sleep(2500);
  const mid = await progress(game);
  const midPath = `${shotDir}/reload-before.png`;
  await game.page.screenshot({ path: midPath });
  rows.push(...(await pageRows(game, '360×640 до перезагрузки')));
  // Small changes wait for the storage interval (Р5-fix, 15 s). A tab reload hides the page first,
  // while it is still alive, and that is when the held save goes out: a write issued during the
  // unload itself does not reach the platform in this mock (nor, so far, is it proven to on the real
  // one), so the audit reloads the way the browser does.
  await game.page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await sleep(500);
  await reloadRelease(game);
  await S.waitScene(game, 'Room', { settleMs: 3000 });
  const restored = await progress(game);
  const afterPath = `${shotDir}/reload-after.png`;
  await game.page.screenshot({ path: afterPath });
  shots.push(
    { path: midPath, caption: 'посреди заказа, до перезагрузки' },
    {
      path: afterPath,
      caption: 'после перезагрузки: тот же заказ, уборка и три выбранных зоны',
    },
  );
  rows.push(
    row(
      '3.2.3 перезагрузка',
      'перезагрузка посреди заказа: та же комната, сделанная уборка, выбранные варианты',
      same(mid, restored),
      same(mid, restored)
        ? `заказ ${restored.order?.slot}, уборка ${restored.order?.tasksDone.length} задач, выбор: ${restored.order?.looks.filter((l) => !l.endsWith(':-')).length} зоны`
        : `было ${JSON.stringify(mid)}, стало ${JSON.stringify(restored)}`,
    ),
  );
  rows.push(await gameReadyRows(game, 'после перезагрузки'));
  rows.push(...(await pageRows(game, '360×640 после перезагрузки')));
  await game.context.close();
  return { rows, shots };
}

/**
 * The platform starts the game muted and in Russian (412 × 915): silence until it turns the sound
 * on; the settings of the room switch the sound and show the languages by their own names.
 */
export async function mutedStart(browser, url, shotDir) {
  const rows = [];
  const shots = [];
  const viewport = { width: 412, height: 915 };
  const game = await openRelease(browser, url, {
    viewport,
    touch: true,
    bridge: { isAudioEnabled: false, language: 'ru' },
  });
  await S.waitOrder(game);
  await sleep(4000);
  await tapBase(game, 180, 600); // a first touch: the sound would be unlocked by now
  const mutedLevel = await loudness(game, 2500);
  await game.page.evaluate(() => window.__audit.control.setAudio(true));
  const onLevel = await waitSound(game);
  await game.page.evaluate(() => window.__audit.control.setAudio(false));
  await sleep(300);
  const offLevel = await loudness(game, 1200);
  rows.push(
    row(
      '3.3.4 isAudioEnabled',
      'старт при isAudioEnabled=false — тишина; audio_state_changed(true) — звук; (false) — снова тишина',
      mutedLevel < SILENCE && onLevel >= SOUND && offLevel < SILENCE,
      `старт RMS ${fmt(mutedLevel)}; включили ${fmt(onLevel)}; выключили ${fmt(offLevel)}`,
    ),
  );
  await game.page.evaluate(() => window.__audit.control.setAudio(true));
  await waitSound(game);
  const language = await game.page.evaluate(() => window.roomFlip.runtime.current.language);
  rows.push(
    row(
      '3.4.2 язык',
      'platform.language = "ru" → игра на русском',
      language === 'ru',
      `язык игры: ${language}`,
    ),
  );
  rows.push(await gameReadyRows(game, '412×915'));

  // The gear of the room: the settings with the sound switch and the languages by name.
  await tapUntil(
    () => tapBase(game, GEAR.x, GEAR.y),
    () => panelOpen(game, 'Room'),
    'шестерёнка комнаты',
  );
  await sleep(800);
  const panelPath = `${shotDir}/room-settings-ru.png`;
  await game.page.screenshot({ path: panelPath });
  shots.push({
    path: panelPath,
    caption: 'шестерёнка в комнате (RU): звук и языки своими названиями',
  });
  const texts = await game.page.evaluate(() => {
    const room = window.__audit.game.scene.getScene('Room');
    const out = [];
    const walk = (o) => {
      if (o.type === 'Text' && o.visible && o.depth >= 0) out.push(o.text);
      o.list?.forEach(walk);
    };
    room.children.list.filter((o) => o.depth >= 1000).forEach(walk);
    return out;
  });
  rows.push(
    row(
      '3.4.4 селектор языка',
      'в настройках языки названы на своём языке',
      texts.includes('English') && texts.includes('Русский'),
      `надписи панели: ${texts.join(' · ')}`,
    ),
  );
  // "Sound: On" is the first choice of the panel (settings-panel.ts: x 214, row 249); a tap turns it off.
  await tapUntil(
    () => tapBase(game, SOUND_CHOICE.x, SOUND_CHOICE.y),
    async () => (await soundSetting(game)) === false,
    'звук: выкл',
  );
  await sleep(400);
  const off = await loudness(game, 1200);
  const setting = await soundSetting(game);
  await tapUntil(
    () => tapBase(game, SOUND_CHOICE.x, SOUND_CHOICE.y),
    () => soundSetting(game),
    'звук: вкл',
  );
  const on = await waitSound(game);
  const soundRow = row(
    '3.3.3 кнопка звука',
    'в комнате: шестерёнка → «Звук» выключает и включает звук',
    off < SILENCE && on >= SOUND && setting === false,
    `выкл: RMS ${fmt(off)} (настройка sound=${setting}); вкл: RMS ${fmt(on)}`,
  );
  rows.push(soundRow);
  await turn(game, { width: 915, height: 412 }, 'поворот в ландшафт', rows, shots, shotDir);
  await turn(game, viewport, 'обратно в портрет', rows, shots, shotDir);
  rows.push(...(await pageRows(game, '412×915')));
  await game.context.close();
  return { rows, shots };
}

/** Plays the order of the room on screen to its result: the cleaning and looks by the session, "Done" by a tap. */
export async function playToResult(game) {
  for (let room = 0; room < 3; room++) {
    await S.cleanAll(game);
    await sleep(1500);
    await S.pickAll(game);
    await sleep(3000);
    const slot = await game.page.evaluate(() => window.roomFlip.session.activeOrder?.activeSlot);
    // "Done" finishes the order, or closes this room and opens the next one of the order.
    await tapUntil(
      () => S.tapLabel(game, /btn-done/, 0),
      async () =>
        (await roomFinished(game)) ||
        (await game.page.evaluate(() => window.roomFlip.session.activeOrder?.activeSlot)) !== slot,
      '«Готово»',
      { waitMs: 4000 },
    );
    if (await roomFinished(game)) return;
    await S.waitScene(game, 'Room', { settleMs: 2500 });
  }
  throw new Error('the order did not finish in three rooms');
}

/** Waits for the result screen to offer its buttons (the sequence of stars and coins is over). */
export async function waitResultButtons(game) {
  for (let i = 0; i < 40; i++) {
    if ((await S.findTargets(game, /btn-primary/)).length > 0) return;
    await sleep(500);
  }
  throw new Error('the result screen has no "Next"');
}

/** One ad from the tap that asks for it to its end: silence and the pause while it runs, then sound. */
async function adRow(game, kind, item, label) {
  await waitAdOpen(game, kind);
  const level = await loudness(game, 700);
  const scenes = await sceneStates(game);
  // The measure must fall inside the ad: a slow machine may get there after it closed.
  const inside = await game.page.evaluate(
    (k) => window.__audit.bridge.ads.filter((a) => a.kind === k).at(-1).closedAt === null,
    kind,
  );
  await waitAdClosed(game, kind, 15000);
  const back = await waitSound(game, 6000);
  return row(
    item,
    `${label}: во время ролика игра на паузе и тихо, после — звук вернулся`,
    inside && level < SILENCE && scenes.every((s) => s.paused) && back >= SOUND,
    `${inside ? '' : 'замер не успел до конца ролика; '}во время: RMS ${fmt(level)}, сцены ${scenes.map((s) => `${s.key}${s.paused ? ' пауза' : ' идёт'}`).join(', ')}; после: RMS ${fmt(back)}`,
  );
}

/** The hub has taken the tap: it is busy (the ad, the ride into the window) or the room is up. */
const roomOpening = (game) =>
  game.page.evaluate(() => {
    const hub = window.__audit.game.scene.getScene('Hub');
    return (
      window.__audit.game.scene.getScene('Room').sys.isActive() ||
      (hub.sys.isActive() && hub.busy === true)
    );
  });

/** From the hub into the room of the next order: a tap on the order's mark, checked. */
export async function enterRoom(game) {
  await S.waitScene(game, 'Hub', { settleMs: 2500 });
  // The mark is looked up again before every tap: the hub's camera may still be moving to it.
  const markAt = () =>
    game.page.evaluate(() => {
      const hub = window.__audit.game.scene.getScene('Hub');
      const find = (list) => {
        for (const o of list) {
          if (o.input?.enabled && /order-mark/.test(o.frame?.name ?? '')) return o;
          const inner = o.list && find(o.list);
          if (inner) return inner;
        }
        return null;
      };
      const o = find(hub.children.list);
      if (!o) return null;
      const m = o.getWorldTransformMatrix();
      // The hub's camera shows the 360 x 640 base as the frame (Р8a): world point = base point.
      return { x: m.tx, y: m.ty };
    });
  await tapUntil(
    async () => {
      const mark = await markAt();
      // Р7: the tap may already be on its way (the interstitial, the ride, the room's atlas).
      if (!mark && (await roomOpening(game))) return;
      if (!mark) throw new Error('order mark not found in the hub');
      await tapBase(game, mark.x, mark.y);
    },
    () => game.page.evaluate(() => window.__audit.game.scene.getScene('Room').sys.isActive()),
    'метка заказа',
    { waitMs: 12000 },
  );
  await S.waitScene(game, 'Room', { settleMs: 3000 });
  await S.waitOrder(game);
}

/**
 * Р7: from the result to the room of the next order. The main button is "Next order" (straight on)
 * or, after the first order and when a house is done, "Next" to the hub, where the order's mark is
 * tapped. Either way the interstitial is asked for on the tap that starts the order, before its
 * room; it is waited for. Returns which way it went.
 */
export async function nextFromResult(game) {
  const asked = await adsAsked(game, 'interstitial');
  const straight = await game.page.evaluate(
    () => window.__audit.game.scene.getScene('Room').result?.deps.nextOrder === true,
  );
  await tapUntil(
    () => S.tapLabel(game, /btn-primary/, 0),
    async () =>
      (await adsAsked(game, 'interstitial')) > asked ||
      (await game.page.evaluate(() => window.__audit.game.scene.getScene('Hub').sys.isActive())),
    straight ? '«Следующий заказ»' : '«Дальше»',
  );
  if (straight) {
    await waitAdClosed(game, 'interstitial', 15000);
    await game.page.waitForFunction(
      () =>
        window.__audit.game.scene.getScene('Room').sys.isActive() &&
        window.roomFlip.session.activeOrder !== null,
      null,
      { timeout: 60000 },
    );
    await S.waitScene(game, 'Room', { settleMs: 3000 });
    await S.waitOrder(game);
    return 'next_order';
  }
  await S.waitScene(game, 'Hub', { settleMs: 2000 });
  await enterRoom(game);
  await waitAdClosed(game, 'interstitial', 15000).catch(() => undefined);
  return 'hub';
}

/** The result of an order: rewarded ×2, then the interstitial when the next order is started. */
export async function adsOverGame(browser, url, shotDir) {
  const rows = [];
  const shots = [];
  const game = await openRelease(browser, url);
  await S.waitOrder(game);
  await sleep(3000);
  await playToResult(game);
  await waitResultButtons(game);
  const resultPath = `${shotDir}/result-x2.png`;
  await game.page.screenshot({ path: resultPath });
  shots.push({ path: resultPath, caption: 'итог: кнопка ×2 со значком рекламы' });
  const coins = await game.page.evaluate(() => window.roomFlip.session.balance);
  const offer = await game.page.evaluate(() => window.roomFlip.session.rewardOffer?.bonus ?? null);
  await tapUntil(
    () => S.tapLabel(game, /btn-gold/, 0),
    async () => (await adsAsked(game, 'rewarded')) > 0,
    '×2',
  );
  rows.push(await adRow(game, 'rewarded', '2.1.6 / 2.2 rewarded', 'rewarded ×2 на итоге'));
  await sleep(1500);
  const after = await game.page.evaluate(() => window.roomFlip.session.balance);
  rows.push(
    row(
      '2.2.5 награда',
      'rewarded досмотрен (состояние rewarded) → монеты ×2 начислены',
      offer !== null && after === coins + offer,
      `было ${coins}, бонус ${offer}, стало ${after}`,
    ),
  );
  await waitResultButtons(game);
  // Р7: the first order's result leads to the hub alone, and no ad comes on the way there.
  await tapUntil(
    () => S.tapLabel(game, /btn-primary/, 0),
    () => game.page.evaluate(() => window.__audit.game.scene.getScene('Hub').sys.isActive()),
    '«Дальше»',
  );
  await S.waitScene(game, 'Hub', { settleMs: 2500 });
  const beforeTap = (await counters(game)).ads.filter((a) => a.kind === 'interstitial').length;
  // The interstitial is asked for when the next order is started, before its room.
  const markTap = enterRoom(game);
  rows.push(
    await adRow(
      game,
      'interstitial',
      '2.1.3 / 2.1.6 interstitial',
      'interstitial по нажатию «начать заказ» в хабе',
    ),
  );
  await markTap;
  const { ads } = await counters(game);
  const asked = ads.filter((a) => a.kind === 'interstitial').length;
  rows.push(
    row(
      'S7 interstitial',
      'Р7: interstitial запрашивается, когда игрок начал следующий заказ (из итога или хаба), до комнаты; не после итога и не перед первым заказом; своего счётчика нет',
      beforeTap === 0 && asked === 1,
      `после итога и в хабе: ${beforeTap}; после нажатия на заказ: ${asked}; все: ${ads.map((a) => a.kind).join(', ')}`,
    ),
  );
  await S.waitScene(game, 'Room', { settleMs: 2000 });
  await S.waitScene(game, 'Room', { settleMs: 500 });
  // The hub's settings are checked from the next result: back to the hub through it.
  await playToResult(game);
  await waitResultButtons(game);
  const pairPath = `${shotDir}/result-next-order.png`;
  await game.page.screenshot({ path: pairPath });
  shots.push({ path: pairPath, caption: 'итог второго заказа: «Следующий заказ» и «В хаб»' });
  // «В хаб» beside «Следующий заказ» (layout.ts RESULT_SCREEN.buttons.pair.hub, with the ×2).
  await sleep(1500);
  await tapUntil(
    () => tapBase(game, 309, 611),
    () => game.page.evaluate(() => window.__audit.game.scene.getScene('Hub').sys.isActive()),
    '«В хаб»',
  );
  await S.waitScene(game, 'Hub', { settleMs: 2500 });
  // The settings of the hub: the same panel, in English.
  await tapUntil(
    () => tapBase(game, GEAR.x, GEAR.y),
    () => panelOpen(game, 'Hub'),
    'шестерёнка хаба',
  );
  await sleep(800);
  const hubPath = `${shotDir}/hub-settings-en.png`;
  await game.page.screenshot({ path: hubPath });
  shots.push({ path: hubPath, caption: 'настройки хаба (EN): English · Русский' });
  rows.push(...(await pageRows(game, 'реклама 360×640')));
  await game.context.close();
  return { rows, shots };
}

/**
 * Р6a: a rewarded ad whose `closed` comes before `rewarded`, and a platform that lifts its pause
 * late (Bridge 2.4.0 even pauses again on that `rewarded`). The ×2 of the result must be paid and
 * the game must run again with its sound, with no tap after the one that asked for the ad.
 */
export async function lateReward(browser, url, shotDir) {
  const rows = [];
  const shots = [];
  const LATE_MS = 1200;
  const LIFT_MS = 3000;
  const game = await openRelease(browser, url, {
    bridge: { rewardedOrder: 'closed-first', lateRewardMs: LATE_MS, pauseLiftMs: LIFT_MS },
  });
  await S.waitOrder(game);
  await sleep(3000);
  await playToResult(game);
  await waitResultButtons(game);
  const coins = await game.page.evaluate(() => window.roomFlip.session.balance);
  const offer = await game.page.evaluate(() => window.roomFlip.session.rewardOffer?.bonus ?? null);
  await tapUntil(
    () => S.tapLabel(game, /btn-gold/, 0),
    async () => (await adsAsked(game, 'rewarded')) > 0,
    '×2',
  );
  await waitAdClosed(game, 'rewarded', 15000);
  // From here on: no input at all.
  let paidAt = null;
  for (let i = 0; i < 80 && paidAt === null; i++) {
    const now = await game.page.evaluate(() => ({
      balance: window.roomFlip.session.balance,
      at: performance.now(),
    }));
    if (offer !== null && now.balance === coins + offer) paidAt = now.at;
    else await sleep(100);
  }
  const ad = await game.page.evaluate(() =>
    window.__audit.bridge.ads.filter((a) => a.kind === 'rewarded').at(-1),
  );
  const stillPaused = await game.page.evaluate(() => window.__audit.control.isPaused());
  const scenes = await sceneStates(game);
  const frameA = await game.page.evaluate(() => window.__audit.game.loop.frame);
  await sleep(500);
  const frameB = await game.page.evaluate(() => window.__audit.game.loop.frame);
  const back = await waitSound(game, 6000);
  const fromClose = paidAt === null ? null : Math.round(paidAt - ad.closedAt);
  const beforeLift = paidAt !== null && (ad.liftedAt === null || paidAt < ad.liftedAt);
  rows.push(
    row(
      '2.2.5 награда (Р6a)',
      `closed раньше rewarded (+${LATE_MS} мс), пауза платформы снимается через ${LIFT_MS} мс: ×2 начислен без касаний`,
      paidAt !== null,
      paidAt === null
        ? `не начислено за 8 с: было ${coins}, бонус ${offer}`
        : `начислено через ${fromClose} мс после closed${beforeLift ? ', раньше снятия паузы платформой' : ''}`,
    ),
  );
  rows.push(
    row(
      '2.1.6 после рекламы (Р6a)',
      'после ролика игра идёт без касания: сцены не на паузе, кадры идут, звук вернулся',
      scenes.every((s) => !s.paused) && frameB > frameA && back >= SOUND,
      `${stillPaused ? 'мок ещё держит паузу; ' : ''}сцены ${scenes.map((s) => `${s.key}${s.paused ? ' пауза' : ' идёт'}`).join(', ')}; кадров за 0,5 с: ${frameB - frameA}; RMS ${back.toExponential(1)}`,
    ),
  );
  const story = game.adTrace.map((line) => line.replace(/^\[bridge-ads\] \d+ ms( \+\d+)? /, ''));
  const closedIdx = story.indexOf('rewarded: state closed');
  const rewardedIdx = story.indexOf('rewarded: state rewarded');
  rows.push(
    row(
      'журнал [bridge-ads] (Р6a)',
      'в консоли последовательность состояний рекламы, пауза платформы и итог',
      closedIdx >= 0 &&
        rewardedIdx > closedIdx &&
        story.some((l) => l.startsWith('platform pause')),
      story.join(' → '),
    ),
  );
  const path = `${shotDir}/late-reward.png`;
  await game.page.screenshot({ path });
  shots.push({ path, caption: 'итог после ролика с поздней наградой: ×2 начислен без касания' });
  rows.push(...(await pageRows(game, 'поздняя награда')));
  await game.context.close();
  return { rows, shots };
}

/**
 * Windows of every shape (Р8a): the canvas covers the page, the frame is whole and centred, the
 * scene goes on past it to the page's edges (no black or white edges, no gaps), and taps past the
 * frame reach nothing.
 */
export async function desktop(browser, url, shotDir, sizes) {
  const rows = [];
  const shots = [];
  for (const viewport of sizes) {
    const size = `${viewport.width}×${viewport.height}`;
    const game = await openRelease(browser, url, { viewport });
    await settle(game);
    const f = await frame(game);
    const problems = frameProblems(f);
    const path = `${shotDir}/desktop-${viewport.width}x${viewport.height}.png`;
    const png = await game.page.screenshot({ path });
    const beyond = await beyondProblems(png, f);
    const outside = await hitsOutsideFrame(game, f);
    shots.push({ path, caption: `окно ${size}` });
    rows.push(
      row(
        '1.4.2.1–3 / 1.6.1 окно',
        `${size}: холст на всё окно, кадр целый, по центру, без искажений и прокрутки`,
        problems.length === 0,
        `${describeFrame(f)}${problems.length ? `: ${problems.join('; ')}` : ''}`,
      ),
    );
    rows.push(
      row(
        'YouTube: боковины',
        `${size}: за кадром фон сцены до краёв окна: без полос, чёрных и белых краёв, продолжает кадр`,
        beyond.problems.length === 0,
        `${beyond.stats.join('; ')}${beyond.problems.length ? ` — ${beyond.problems.join('; ')}` : ''}`,
      ),
    );
    rows.push(
      row(
        'Р8a: ввод в кадре',
        `${size}: тап за кадром ничего не задевает`,
        outside.hits.length === 0,
        outside.points
          ? `${outside.points} точек за кадром, попаданий ${outside.hits.length}${outside.hits.length ? `: ${outside.hits.slice(0, 5).join(', ')}` : ''}`
          : 'кадр на всё окно, точек за кадром нет',
      ),
    );
    rows.push(await gameReadyRows(game, size));
    rows.push(...(await pageRows(game, size)));
    await game.context.close();
  }
  return { rows, shots };
}

/**
 * A turn of a big phone or a tablet in the middle of the cleaning (Р8a): 412×915 → 915×412 → 412×915.
 * The mode changes with the window; since Р8c the room is landscape in 915×412, so it is rebuilt
 * from the session each way, and the progress (a stain half rubbed off included) stays.
 */
export async function turnMidOrder(browser, url, shotDir) {
  const rows = [];
  const shots = [];
  const portrait = { width: 412, height: 915 };
  const game = await openRelease(browser, url, { viewport: portrait, touch: true });
  await S.waitOrder(game);
  await sleep(3000);
  await game.page.evaluate(() => {
    const s = window.roomFlip.session;
    const slot = s.activeOrder.activeSlot;
    const stain = s.roomView(slot).tasks.find((t) => t.kind === 'stain' && !t.done);
    s.reportCleaning(slot, stain.id, 0.3);
    // A restart keeps the Scene object but builds a new stage: the mark sits on the stage.
    window.__audit.game.scene.getScene('Room').stage.__auditMark = 'before-turn';
  });
  const before = await progress(game);
  const steps = [];
  for (const size of [{ width: 915, height: 412 }, portrait]) {
    await game.page.setViewportSize(size);
    await sleep(1500);
    const f = await frame(game);
    const kind = await game.page.evaluate(
      () => window.__audit.game.scene.getScene('Room').frameCamera.layout.kind,
    );
    const want = size.width > size.height ? 'landscape' : 'portrait';
    const problems = frameProblems(f);
    if (kind !== want) problems.push(`раскладка комнаты ${kind}, ждали ${want}`);
    const path = `${shotDir}/turn-${size.width}x${size.height}-room.png`;
    const png = await game.page.screenshot({ path });
    const beyond = await beyondProblems(png, f);
    shots.push({ path, caption: `поворот посреди уборки: ${size.width}×${size.height}` });
    steps.push({ size, f, problems: [...problems, ...beyond.problems] });
  }
  const kept = await game.page.evaluate(
    () => window.__audit.game.scene.getScene('Room').stage.__auditMark === 'before-turn',
  );
  const after = await progress(game);
  for (const { size, f, problems } of steps) {
    rows.push(
      row(
        '1.4.1.3 / 1.6.1 поворот',
        `412×915 ↔ 915×412: ${size.width}×${size.height}, режим по форме окна, кадр по центру, фон до краёв`,
        problems.length === 0,
        `${describeFrame(f)}${problems.length ? `: ${problems.join('; ')}` : ''}`,
      ),
    );
  }
  rows.push(
    row(
      '1.4.1.4 / 3.2.3 поворот',
      '412×915 → 915×412 → 412×915 посреди уборки: комната пересобрана в ландшафте и обратно (Р8c), прогресс (и полстёртое пятно) на месте',
      !kept && same(before, after),
      `${kept ? 'сцена не пересобрана' : 'сцена пересобрана'}; ${same(before, after) ? 'прогресс тот же' : `было ${JSON.stringify(before)}, стало ${JSON.stringify(after)}`}`,
    ),
  );
  rows.push(...(await pageRows(game, '412×915 после поворота')));
  await game.context.close();
  return { rows, shots };
}

/**
 * A long session (3.4, 1.6): orders one after another through the real result and hub, ads after
 * each, ×2 on every second one, the platform pausing and the page hiding between them.
 */
export async function longSession(browser, url, orders, shotDir) {
  const rows = [];
  const storage = platformStorage();
  const game = await openRelease(browser, url, { storage });
  const timeline = [];
  const started = Date.now();
  let played = 0;
  const ways = [];
  try {
    await S.waitOrder(game);
    await sleep(3000);
    for (let n = 1; n <= orders; n++) {
      await playToResult(game);
      await waitResultButtons(game);
      if (n % 2 === 0) {
        const asked = await adsAsked(game, 'rewarded');
        await tapUntil(
          () => S.tapLabel(game, /btn-gold/, 0),
          async () => (await adsAsked(game, 'rewarded')) > asked,
          '×2',
        );
        await waitAdClosed(game, 'rewarded', 15000);
        await sleep(1500);
        await waitResultButtons(game);
      }
      if (n < orders) ways.push(await nextFromResult(game));
      // Between the orders: the platform pauses, or the page goes to the background, now and then.
      if (n % 3 === 0) {
        await game.page.evaluate(() => window.__audit.control.setPaused(true));
        await sleep(800);
        await game.page.evaluate(() => window.__audit.control.setPaused(false));
      }
      if (n % 4 === 0) {
        await game.page.evaluate(() => {
          Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            get: () => 'hidden',
          });
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await sleep(800);
        await game.page.evaluate(() => {
          delete document.visibilityState;
          delete document.hidden;
          document.dispatchEvent(new Event('visibilitychange'));
        });
      }
      played = n;
      const p = await progress(game);
      timeline.push(
        `${n}: заказов ${p.ordersCompleted}, монет ${p.balance}, ${Math.round((Date.now() - started) / 1000)} с`,
      );
      console.error(`  long session: order ${n}/${orders}`);
    }
  } catch (error) {
    await game.page.screenshot({ path: `${shotDir}/long-stopped.png` }).catch(() => undefined);
    rows.push(
      row(
        '1.6 длинная сессия',
        `${orders} заказов подряд`,
        false,
        `остановилась на заказе ${played + 1}: ${error.message.split('\n')[0]}`,
      ),
    );
  }
  const { ads, storage: calls } = await counters(game);
  const guard = game.errors.filter((e) => e.includes('[freeze-guard]'));
  const saved = storage.values.get('room-flip.save');
  if (played === orders) {
    rows.push(
      row(
        '1.6 длинная сессия',
        `${orders} заказов подряд: итог, ×2 через раз, «Следующий заказ» или хаб, interstitial перед каждым новым заказом, пауза и сворачивание между ними`,
        game.errors.length === 0 &&
          ads.filter((a) => a.kind === 'interstitial').length === orders - 1,
        `сыграно ${played} за ${Math.round((Date.now() - started) / 1000)} с; дальше: «Следующий заказ» ${ways.filter((w) => w === 'next_order').length}, через хаб ${ways.filter((w) => w === 'hub').length}; рекламы: interstitial ${ads.filter((a) => a.kind === 'interstitial').length}, rewarded ${ads.filter((a) => a.kind === 'rewarded').length}; storage.set ${calls.set}; сейв ${saved ? saved.length : 0} Б`,
      ),
    );
  }
  rows.push(
    row(
      '1.6 freeze-guard',
      'freeze-guard за длинную сессию не сработал',
      guard.length === 0,
      guard.length ? guard.join(' | ') : '0 срабатываний',
    ),
  );
  rows.push(...(await pageRows(game, 'длинная сессия')));
  await game.context.close();
  return { rows, shots: [], timeline };
}
