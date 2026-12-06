// Р8b: the hub in the landscape frame. Each window of the list on a save past the first order (the
// hub comes up): the mode, the frame, the background past it, taps past it, the touch areas; on
// 1280×720 the hub is also played: settings, catalog, the mouse over buttons, a turn of the window,
// the ride into the window and back, and five orders through the real result and hub (the house
// done and the street moving on, an order of two rooms).
import { sleep, topAt } from '../feel-audit/browser.mjs';
import * as S from '../feel-audit/states.mjs';
import {
  beyondProblems,
  describeFrame,
  frame,
  frameProblems,
  hitsOutsideFrame,
  row,
  tapBase,
  tapUntil,
  waitAdClosed,
} from './checks.mjs';
import { openRelease, platformStorage, reloadRelease } from './harness.mjs';
import {
  enterRoom,
  nextFromResult,
  pageRows,
  playToResult,
  waitResultButtons,
} from './scenarios.mjs';

/** docs/FEEL.md: a touch target at least 44 × 44 base px, 8 px between targets. */
const MIN_TOUCH = 44;
const MIN_GAP = 8;
/** Whether a window is landscape by its shape (layout.json: 1.2). */
const LANDSCAPE_AT = 1.2;

const hubActive = (game) =>
  game.page.evaluate(() => window.__audit.game.scene.getScene('Hub').sys.isActive());
const hubLayout = (game) =>
  game.page.evaluate(() => {
    const hub = window.__audit.game.scene.getScene('Hub');
    return { kind: hub.frameCamera.layout.kind, frame: hub.frameCamera.layout.frame };
  });

/** A save past the first order: the hub comes up on the next start. */
async function toHub(game) {
  await S.waitOrder(game);
  await S.playOrders(game, 1);
  await reloadRelease(game);
  await S.waitScene(game, 'Hub', { settleMs: 3500 });
}

/** The hub's touch areas in base px (the frame's units). */
async function hubTargets(game, f) {
  const { listTargets } = await import('../feel-audit/browser.mjs');
  const all = await game.page.evaluate(listTargets);
  const k = f.w / (f.base?.w ?? 360);
  return all
    .filter((t) => t.scene === 'Hub' && t.visible)
    .map((t) => ({
      label: t.label,
      id: t.id,
      left: (t.x - f.x) / k,
      top: (t.y - f.y) / k,
      w: t.w / k,
      h: t.h / k,
    }));
}

const gapOf = (a, b) =>
  Math.max(
    a.left - (b.left + b.w),
    b.left - (a.left + a.w),
    a.top - (b.top + b.h),
    b.top - (a.top + a.h),
    0,
  );

function targetRows(size, targets) {
  const small = targets.filter((t) => t.w < MIN_TOUCH - 0.5 || t.h < MIN_TOUCH - 0.5);
  const close = [];
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const a = targets[i];
      const b = targets[j];
      if (gapOf(a, b) < MIN_GAP - 0.5)
        close.push(`${a.label} / ${b.label}: ${gapOf(a, b).toFixed(0)}`);
    }
  }
  const outside = targets.filter((t) => t.left < -0.5 || t.top < -0.5);
  return [
    row(
      'FEEL: цели нажатия',
      `${size}: цели хаба ≥ ${MIN_TOUCH} × ${MIN_TOUCH} базовых px, зазор ≥ ${MIN_GAP}, внутри кадра`,
      small.length === 0 && close.length === 0 && outside.length === 0 && targets.length >= 4,
      `${targets.length} целей: ${targets.map((t) => `${t.label.split('/').pop()} ${Math.round(t.w)}×${Math.round(t.h)}`).join(', ')}${small.length ? `; мелкие: ${small.map((t) => t.label).join(', ')}` : ''}${close.length ? `; близко: ${close.join('; ')}` : ''}`,
    ),
  ];
}

/** The hub on one window. */
async function hubOn(browser, url, viewport, shotDir) {
  const size = `${viewport.width}×${viewport.height}`;
  const rows = [];
  const game = await openRelease(browser, url, { viewport });
  await toHub(game);
  const f = await frame(game);
  const layout = await hubLayout(game);
  const want = viewport.width / viewport.height >= LANDSCAPE_AT ? 'landscape' : 'portrait';
  const wantFrame = want === 'landscape' ? '800×450' : '360×640';
  const problems = frameProblems(f);
  const path = `${shotDir}/hub-${viewport.width}x${viewport.height}.png`;
  const png = await game.page.screenshot({ path });
  const beyond = await beyondProblems(png, f);
  const outside = await hitsOutsideFrame(game, f);
  rows.push(
    row(
      'Р8b: хаб',
      `${size}: раскладка хаба ${want === 'landscape' ? 'ландшафтная, кадр 800×450' : 'портретная, кадр 360×640'}; холст на всё окно, кадр целый и по центру`,
      layout.kind === want &&
        `${layout.frame.width}×${layout.frame.height}` === wantFrame &&
        problems.length === 0,
      `хаб: ${layout.kind}, кадр ${layout.frame.width}×${layout.frame.height}; ${describeFrame(f)}${problems.length ? `: ${problems.join('; ')}` : ''}`,
    ),
    row(
      'YouTube: боковины',
      `${size}, хаб: за кадром фон до краёв окна, без чёрных и белых краёв, продолжает кадр`,
      beyond.problems.length === 0,
      `${beyond.stats.join('; ')}${beyond.problems.length ? ` — ${beyond.problems.join('; ')}` : ''}`,
    ),
    row(
      'Р8a: ввод в кадре',
      `${size}, хаб: тап за кадром ничего не задевает`,
      outside.hits.length === 0,
      outside.points
        ? `${outside.points} точек за кадром, попаданий ${outside.hits.length}${outside.hits.length ? `: ${outside.hits.slice(0, 5).join(', ')}` : ''}`
        : 'кадр на всё окно, точек за кадром нет',
    ),
  );
  if (want === 'landscape') rows.push(...targetRows(size, await hubTargets(game, f)));
  rows.push(...(await pageRows(game, `${size}, хаб`)));
  await game.context.close();
  return { rows, shots: [{ path, caption: `хаб ${size}` }] };
}

/** A real mouse at a base point of the frame. */
async function mouseAt(game, x, y) {
  const f = await frame(game);
  const k = f.w / (f.base?.w ?? 360);
  return { x: f.x + x * k, y: f.y + y * k };
}

const cursor = (game) =>
  game.page.evaluate(() => window.__audit.game.canvas.style.cursor || 'default');

/** The landscape hub played on 1280×720. */
async function hubPlayed(browser, url, shotDir) {
  const rows = [];
  const shots = [];
  const shot = async (name, caption) => {
    const path = `${shotDir}/hub-land-${name}.png`;
    await game.page.screenshot({ path });
    shots.push({ path, caption });
  };
  const viewport = { width: 1280, height: 720 };
  const game = await openRelease(browser, url, { viewport, storage: platformStorage() });
  await toHub(game);
  // Р8b: the hub's grid as the scene uses it (layout.ts, STYLE §21.2).
  const grid = await game.page.evaluate(() => {
    const g = window.__audit.game.scene.getScene('Hub').frameCamera.layout.hub;
    return { gear: g.settings, catalog: g.catalog, start: g.card.start };
  });

  // Settings: the gear, the panel at §21.9's place, closed by its button.
  await tapUntil(
    () => tapBase(game, grid.gear.x, grid.gear.y),
    () =>
      game.page.evaluate(() => Boolean(window.__audit.game.scene.getScene('Hub').settingsPanel)),
    'шестерёнка',
  );
  await sleep(500);
  const settingsRoot = await game.page.evaluate(() => {
    const p = window.__audit.game.scene.getScene('Hub').settingsPanel.root;
    return { x: p.x, y: p.y, scale: p.scaleX };
  });
  await shot('settings', 'хаб 1280×720: настройки');
  await tapUntil(
    () => tapBase(game, 400, 316),
    () => game.page.evaluate(() => !window.__audit.game.scene.getScene('Hub').settingsPanel),
    '«Закрыть» настроек',
  );
  rows.push(
    row(
      'Р8b: настройки',
      '1280×720: шестерёнка открывает настройки по центру кадра (§21.9: панель портрета + (220, −75)), «Закрыть» (400, 316) закрывает',
      settingsRoot.x === 220 && settingsRoot.y === -75 && settingsRoot.scale === 1,
      `панель сдвинута на (${settingsRoot.x}, ${settingsRoot.y}), масштаб ${settingsRoot.scale}`,
    ),
  );

  // Catalog (Р8d, STYLE §21.8): the landscape sheet in place over the frame, two columns; «Мир» by a
  // real tap, «Закрыть» (162, 376) closes; opened again, a tap on the dim closes it too.
  const openCatalog = async () => {
    await sleep(600);
    await tapUntil(
      () => tapBase(game, grid.catalog.x, grid.catalog.y),
      () =>
        game.page.evaluate(() => Boolean(window.__audit.game.scene.getScene('Hub').catalogSheet)),
      '«Каталог»',
    );
    await sleep(600);
  };
  const catalogState = () =>
    game.page.evaluate(() => {
      const c = window.__audit.game.scene.getScene('Hub').catalogSheet;
      return c ? { open: true, section: c.section } : { open: false, section: null };
    });
  await openCatalog();
  const sheet = await game.page.evaluate(() => {
    const c = window.__audit.game.scene.getScene('Hub').catalogSheet;
    const p = c.at.panel;
    return { scale: c.root.scaleX, x: c.root.x, y: c.root.y, panel: p };
  });
  await shot('catalog', 'хаб 1280×720: каталог, вкладка «Стили» (§21.8)');
  await tapUntil(
    () => tapBase(game, 224, 104),
    async () => (await catalogState()).section === 'world',
    'вкладка «Мир»',
  );
  await sleep(500);
  await shot('catalog-world', 'хаб 1280×720: каталог, вкладка «Мир» (§21.8)');
  await tapUntil(
    () => tapBase(game, 162, 376),
    async () => !(await catalogState()).open,
    '«Закрыть» каталога',
  );
  await openCatalog();
  await tapUntil(
    () => tapBase(game, 790, 440),
    async () => !(await catalogState()).open,
    'затемнение каталога',
  );
  const p = sheet.panel;
  rows.push(
    row(
      'Р8d: каталог',
      '1280×720: «Каталог» открывает лист 744×386 в (400, 225) без масштаба (§21.8), «Мир» (224, 104) переключает, «Закрыть» (162, 376) и тап по затемнению закрывают',
      sheet.scale === 1 &&
        sheet.x === 0 &&
        sheet.y === 0 &&
        p.x === 400 &&
        p.y === 225 &&
        p.w === 744 &&
        p.h === 386,
      `масштаб ${sheet.scale}, сдвиг (${sheet.x}, ${sheet.y}), панель ${p.w}×${p.h} в (${p.x}, ${p.y})`,
    ),
  );

  // The mouse: a hand over the buttons, the arrow past them; a press on «Начать» dragged off it is
  // no tap (the order does not start), and the hub still takes the next tap.
  await sleep(600);
  const over = await mouseAt(game, grid.start.x, grid.start.y);
  await game.page.mouse.move(over.x, over.y, { steps: 4 });
  await sleep(200);
  const onButton = await cursor(game);
  const away = await mouseAt(game, 300, 200);
  await game.page.mouse.move(away.x, away.y, { steps: 4 });
  await sleep(200);
  const offButton = await cursor(game);
  await game.page.mouse.move(over.x, over.y, { steps: 4 });
  await game.page.mouse.down();
  await game.page.mouse.move(over.x - 160, over.y - 120, { steps: 10 });
  await game.page.mouse.up();
  await sleep(1200);
  const started = await game.page.evaluate(() => window.roomFlip.session.activeOrder !== null);
  const gear = await mouseAt(game, grid.gear.x, grid.gear.y);
  const [gearHit] = await game.page.evaluate(topAt, [[gear.x, gear.y]]);
  rows.push(
    row(
      'FEEL: мышь',
      '1280×720: над кнопкой курсор-рука, мимо — стрелка; нажал на «Начать» и увёл мышь — заказ не начат',
      onButton === 'pointer' && offButton !== 'pointer' && !started && gearHit !== null,
      `над «Начать»: ${onButton}, мимо: ${offButton}; увёл с кнопки: ${started ? 'заказ начат' : 'заказ не начат'}; шестерёнка ловит курсор: ${gearHit !== null}`,
    ),
  );

  // A turn of the window while the hub is idle: the hub is rebuilt in the other layout and back.
  const steps = [];
  for (const size of [
    { width: 720, height: 1280 },
    { width: 1280, height: 720 },
  ]) {
    await game.page.setViewportSize(size);
    await sleep(2500);
    const f = await frame(game);
    const layout = await hubLayout(game);
    steps.push(
      `${size.width}×${size.height}: ${layout.kind} ${layout.frame.width}×${layout.frame.height}, ${describeFrame(f)}${frameProblems(f).length ? `: ${frameProblems(f).join('; ')}` : ''}`,
    );
    if (size.width === 720) {
      if (layout.kind !== 'portrait' || frameProblems(f).length) steps.push('НЕ ТАК');
      await shot('turn-720x1280', 'хаб: окно 720×1280 (портрет) после ландшафта');
    } else if (layout.kind !== 'landscape' || frameProblems(f).length) steps.push('НЕ ТАК');
  }
  rows.push(
    row(
      'Р8b: смена режима',
      '1280×720 → 720×1280 → 1280×720 в хабе: хаб пересобран в портрете и обратно в ландшафте',
      !steps.includes('НЕ ТАК'),
      steps.filter((s) => s !== 'НЕ ТАК').join('; '),
    ),
  );

  // The ride into the window by the order's mark and back by the room's «назад».
  await enterRoom(game);
  await waitAdClosed(game, 'interstitial', 15000).catch(() => undefined);
  const roomBase = (await frame(game)).base;
  await shot('room', 'комната после пролёта из ландшафтного хаба (ландшафтная с Р8c)');
  await tapUntil(
    () => tapBase(game, 30, 29),
    () => hubActive(game),
    '«назад» комнаты',
  );
  await sleep(500);
  await shot('zoom-out', 'хаб 1280×720: выезд из окна');
  await S.waitScene(game, 'Hub', { settleMs: 3000 });
  const back = await hubLayout(game);
  rows.push(
    row(
      'Р8b: пролёты',
      '1280×720: метка на окне → зум в окно → ландшафтная комната (Р8c); «назад» → выезд из окна в ландшафтный хаб',
      back.kind === 'landscape' && roomBase?.w === 800,
      `комната: кадр ${roomBase?.w}×${roomBase?.h}; обратно: хаб ${back.kind} ${back.frame.width}×${back.frame.height}`,
    ),
  );

  // Five orders through the real result and hub: the arrivals the hub takes on the way.
  await game.page.evaluate(() => {
    const hub = window.__audit.game.scene.getScene('Hub');
    window.__hubArrivals = [];
    const init = hub.init.bind(hub);
    hub.init = (data) => {
      window.__hubArrivals.push(data?.arrival ?? 'cold');
      init(data);
    };
  });
  const ways = [];
  let problem = null;
  try {
    await enterRoom(game);
    for (let n = 1; n <= 5; n++) {
      await playToResult(game);
      await waitResultButtons(game);
      if (n < 5) ways.push(await nextFromResult(game));
    }
  } catch (error) {
    problem = error.message.split('\n')[0];
    await shot('stopped', 'хаб 1280×720: заказы остановились');
  }
  const arrivals = await game.page.evaluate(() => window.__hubArrivals);
  const seen = (a) => arrivals.includes(a);
  rows.push(
    row(
      'Р8b: заказы через хаб',
      '1280×720: заказы через итог и хаб: возврат из итога, улица едет к следующему дому, пролёт между двумя комнатами заказа',
      problem === null && seen('result') && seen('panned') && seen('between'),
      `${problem ? `остановилось: ${problem}; ` : ''}прибытия хаба: ${arrivals.join(', ')}; дальше: ${ways.join(', ')}`,
    ),
  );
  rows.push(...(await pageRows(game, '1280×720, хаб сыгран')));
  await game.context.close();
  return { rows, shots };
}

/** Р8b: every window of the list, then the landscape hub played. */
export async function hubLandscape(browser, url, shotDir, sizes) {
  const rows = [];
  const shots = [];
  for (const viewport of sizes) {
    const result = await hubOn(browser, url, viewport, shotDir);
    rows.push(...result.rows);
    shots.push(...result.shots);
  }
  const played = await hubPlayed(browser, url, shotDir);
  rows.push(...played.rows);
  shots.push(...played.shots);
  return { rows, shots };
}
