// Р8c: the room and the result in the landscape frame. Each window of the list from the first launch
// (the first order's room): the mode, the frame, the background past it, taps past it, the touch areas,
// the cleaning, the tray and the result, each on a screenshot. On 1280×720 the room is also played:
// trash dragged out by the mouse, the cursor over the cards, the wheel, a turn of the window in the
// middle of the cleaning and of the furnishing, an order of two rooms with its two wipes.
import { drag, line, sleep } from '../feel-audit/browser.mjs';
import { deliveryPoint, snapshotDirt } from '../feel-audit/dirt-audit.mjs';
import * as S from '../feel-audit/states.mjs';
import {
  beyondProblems,
  describeFrame,
  frame,
  frameProblems,
  hitsOutsideFrame,
  row,
  tapUntil,
} from './checks.mjs';
import { openRelease, platformStorage, progress, reloadRelease } from './harness.mjs';
import { pageRows, waitResultButtons } from './scenarios.mjs';

/** docs/FEEL.md: a touch target at least 44 × 44 base px, 8 px between targets. */
const MIN_TOUCH = 44;
const MIN_GAP = 8;
/** Whether a window is landscape by its shape (layout.json: 1.2). */
const LANDSCAPE_AT = 1.2;

const roomLayout = (game) =>
  game.page.evaluate(() => {
    const room = window.__audit.game.scene.getScene('Room');
    return { kind: room.frameCamera.layout.kind, frame: room.frameCamera.layout.frame };
  });

/** A base point of the frame on the page (CSS px). */
async function pageOf(game, x, y) {
  const f = await frame(game);
  const k = f.w / (f.base?.w ?? 360);
  return { x: f.x + x * k, y: f.y + y * k };
}

/** The room's touch areas in base px (the frame's units), visible ones of the Room scene. */
async function roomTargets(game) {
  const { listTargets } = await import('../feel-audit/browser.mjs');
  const f = await frame(game);
  const all = await game.page.evaluate(listTargets);
  const k = f.w / (f.base?.w ?? 360);
  return (
    all
      .filter((t) => t.scene === 'Room' && t.visible)
      .map((t) => ({
        label: t.label,
        type: t.type,
        left: (t.x - f.x) / k,
        top: (t.y - f.y) / k,
        w: t.w / k,
        h: t.h / k,
      }))
      // Surfaces (the camera's window, veils, the delivery area) are not buttons.
      .filter((t) => !(t.w >= 300 && t.h >= 300) && t.type !== 'Zone')
  );
}

const gapOf = (a, b) =>
  Math.max(
    a.left - (b.left + b.w),
    b.left - (a.left + a.w),
    a.top - (b.top + b.h),
    b.top - (a.top + a.h),
  );

/** Size and gaps of the targets on screen; the rows of one column touching are one list (Ф12.14). */
function targetRow(where, targets) {
  const small = targets.filter((t) => t.w < MIN_TOUCH - 0.5 || t.h < MIN_TOUCH - 0.5);
  const close = [];
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const a = targets[i];
      const b = targets[j];
      const inside = (p, q) =>
        p.left >= q.left - 1 &&
        p.top >= q.top - 1 &&
        p.left + p.w <= q.left + q.w + 1 &&
        p.top + p.h <= q.top + q.h + 1;
      if (inside(a, b) || inside(b, a)) continue;
      if (gapOf(a, b) < MIN_GAP - 0.5)
        close.push(
          `${a.label.split('/').pop()} / ${b.label.split('/').pop()}: ${gapOf(a, b).toFixed(0)}`,
        );
    }
  }
  return row(
    'FEEL: цели нажатия',
    `${where}: цели ≥ ${MIN_TOUCH} × ${MIN_TOUCH} базовых px, зазор ≥ ${MIN_GAP}`,
    small.length === 0 && close.length === 0 && targets.length >= 2,
    `${targets.length} целей: ${targets.map((t) => `${t.label.split('/').pop()} ${Math.round(t.w)}×${Math.round(t.h)}`).join(', ')}${small.length ? `; мелкие: ${small.map((t) => `${t.label} ${Math.round(t.w)}×${Math.round(t.h)}`).join(', ')}` : ''}${close.length ? `; близко: ${close.join('; ')}` : ''}`,
  );
}

/** The room of the first order on one window: cleaning, tray, result. */
async function roomOn(browser, url, viewport, shotDir) {
  const size = `${viewport.width}×${viewport.height}`;
  const tag = `${viewport.width}x${viewport.height}`;
  const want = viewport.width / viewport.height >= LANDSCAPE_AT ? 'landscape' : 'portrait';
  const wantFrame = want === 'landscape' ? '800×450' : '360×640';
  const rows = [];
  const shots = [];
  const shot = async (name, caption) => {
    const path = `${shotDir}/${name}-${tag}.png`;
    const png = await game.page.screenshot({ path });
    shots.push({ path, caption: `${caption} ${size}` });
    return png;
  };
  const game = await openRelease(browser, url, { viewport });
  await S.waitScene(game, 'Room', { settleMs: 3500 });
  await S.waitOrder(game);
  const f = await frame(game);
  const layout = await roomLayout(game);
  const problems = frameProblems(f);
  const png = await shot('room-clean', 'комната, уборка');
  const beyond = await beyondProblems(png, f);
  const outside = await hitsOutsideFrame(game, f);
  rows.push(
    row(
      'Р8c: комната',
      `${size}: раскладка комнаты ${want === 'landscape' ? 'ландшафтная, кадр 800×450' : 'портретная, кадр 360×640'}; кадр целый и по центру`,
      layout.kind === want &&
        `${layout.frame.width}×${layout.frame.height}` === wantFrame &&
        problems.length === 0,
      `комната: ${layout.kind}, кадр ${layout.frame.width}×${layout.frame.height}; ${describeFrame(f)}${problems.length ? `: ${problems.join('; ')}` : ''}`,
    ),
    row(
      'YouTube: боковины',
      `${size}, комната: за кадром фон до краёв окна, без чёрных и белых краёв`,
      beyond.problems.length === 0,
      `${beyond.stats.join('; ')}${beyond.problems.length ? ` — ${beyond.problems.join('; ')}` : ''}`,
    ),
    row(
      'Р8a: ввод в кадре',
      `${size}, комната: тап за кадром ничего не задевает`,
      outside.hits.length === 0,
      outside.points
        ? `${outside.points} точек за кадром, попаданий ${outside.hits.length}${outside.hits.length ? `: ${outside.hits.slice(0, 5).join(', ')}` : ''}`
        : 'кадр на всё окно, точек за кадром нет',
    ),
  );
  if (want === 'landscape') rows.push(targetRow(`${size}, уборка`, await roomTargets(game)));

  await S.cleanAll(game);
  await sleep(3500);
  await shot('room-furnish', 'комната, обстановка');
  if (want === 'landscape') rows.push(targetRow(`${size}, обстановка`, await roomTargets(game)));

  await S.pickAll(game);
  await sleep(3000);
  await tapUntil(
    () => S.tapLabel(game, /btn-done/, 0),
    () => game.page.evaluate(() => Boolean(window.__audit.game.scene.getScene('Room').result)),
    '«Готово»',
    { waitMs: 4000 },
  );
  await waitResultButtons(game);
  await sleep(2500);
  await shot('result', 'итог');
  const placed = await game.page.evaluate(() => {
    const room = window.__audit.game.scene.getScene('Room');
    const grid = room.grid;
    return {
      panel: grid.result.panel,
      stage: { x: room.stage.x, y: room.stage.y },
      anchor: grid.anchor.result,
      client: { x: room.portrait.holder.x, y: room.portrait.holder.y },
      want: grid.resultClient.portrait,
    };
  });
  rows.push(
    row(
      'Р8c: итог',
      `${size}: панель итога ${want === 'landscape' ? 'справа (§21.7: центр 620, 316), комната слева (фокус x 230), клиент над панелью (484, 94)' : 'как в портрете (§18.2)'}`,
      want === 'landscape'
        ? placed.panel.x === 620 &&
            placed.panel.y === 316 &&
            placed.client.x === placed.want.x &&
            placed.client.y === placed.want.y &&
            Math.abs(placed.stage.x - (placed.anchor.x - 180)) < 0.5
        : placed.panel.x === 180 && placed.panel.y === 526,
      `панель (${placed.panel.x}, ${placed.panel.y}); комната сдвинута на (${placed.stage.x.toFixed(0)}, ${placed.stage.y.toFixed(0)}); портрет (${placed.client.x}, ${placed.client.y})`,
    ),
  );
  if (want === 'landscape') rows.push(targetRow(`${size}, итог`, await roomTargets(game)));
  rows.push(...(await pageRows(game, `${size}, комната и итог`)));
  await game.context.close();
  return { rows, shots };
}

const cursor = (game) =>
  game.page.evaluate(() => window.__audit.game.canvas.style.cursor || 'default');

/** Trash dragged out of the room by a real mouse (base px turned into the page's). */
async function dragTrashOut(game) {
  const pieces = await game.page.evaluate(snapshotDirt);
  const piece = pieces.find((p) => p.box && p.kind === 'trash' && !p.done);
  if (!piece) return { ok: false, what: 'мусора нет' };
  const from = await pageOf(game, (piece.box.l + piece.box.r) / 2, (piece.box.t + piece.box.b) / 2);
  const point = await game.page.evaluate(deliveryPoint);
  const to = await pageOf(game, point.x, point.y);
  await drag(game, line(from, to, 10), { stepMs: 16, endHoldMs: 200 });
  await sleep(1500);
  const done = await game.page.evaluate((id) => {
    const s = window.roomFlip.session;
    return s.roomView(s.activeOrder.activeSlot).tasks.find((t) => t.id === id)?.done ?? false;
  }, piece.task);
  return {
    ok: done,
    what: `${piece.task} из (${Math.round((piece.box.l + piece.box.r) / 2)}, ${Math.round((piece.box.t + piece.box.b) / 2)}) в (${point.x}, ${point.y})`,
  };
}

/** The landscape room played on 1280×720. */
async function roomPlayed(browser, url, shotDir) {
  const rows = [];
  const shots = [];
  const viewport = { width: 1280, height: 720 };
  const game = await openRelease(browser, url, { viewport, storage: platformStorage() });
  const shot = async (name, caption) => {
    const path = `${shotDir}/room-land-${name}.png`;
    await game.page.screenshot({ path });
    shots.push({ path, caption });
  };
  await S.waitScene(game, 'Room', { settleMs: 3500 });
  await S.waitOrder(game);

  // The mouse drags trash out to the delivery area right of the room (§21.5: x 200-800).
  const dragged = await dragTrashOut(game);
  rows.push(
    row(
      'Р8c: мусор мышью',
      '1280×720: мусор перетащен мышью из комнаты в область сдачи (x ≥ 200, минус силуэт) и засчитан',
      dragged.ok,
      dragged.what,
    ),
  );

  // A turn in the middle of the cleaning: a stain half rubbed off, the room rebuilt in the other
  // layout and back, the progress the same.
  await game.page.evaluate(() => {
    const s = window.roomFlip.session;
    const slot = s.activeOrder.activeSlot;
    const stain = s.roomView(slot).tasks.find((t) => t.kind === 'stain' && !t.done);
    if (stain) s.reportCleaning(slot, stain.id, 0.3);
  });
  const turnRows = async (stage) => {
    const before = await progress(game);
    const steps = [];
    for (const size of [{ width: 720, height: 1280 }, viewport]) {
      await game.page.setViewportSize(size);
      await sleep(3000);
      const f = await frame(game);
      const layout = await roomLayout(game);
      const want = size.width > size.height ? 'landscape' : 'portrait';
      const bad = layout.kind !== want || frameProblems(f).length > 0;
      steps.push(
        `${size.width}×${size.height}: ${layout.kind} ${layout.frame.width}×${layout.frame.height}${bad ? ' НЕ ТАК' : ''}`,
      );
      if (size.width === 720)
        await shot(`turn-${stage}-720x1280`, `${stage}: окно 720×1280 после ландшафта`);
    }
    const after = await progress(game);
    const same = JSON.stringify(before) === JSON.stringify(after);
    return row(
      'Р8c: смена режима',
      `1280×720 → 720×1280 → 1280×720 посреди ${stage === 'clean' ? 'уборки' : 'обстановки'}: комната пересобрана в портрете и обратно, ${stage === 'clean' ? 'уборка' : 'выбор'} на месте`,
      same && !steps.some((s) => s.includes('НЕ ТАК')),
      `${steps.join('; ')}; ${same ? 'прогресс тот же' : `было ${JSON.stringify(before)}, стало ${JSON.stringify(after)}`}`,
    );
  };
  rows.push(await turnRows('clean'));

  // Furnishing: the room moved left (§21.4: focus x 365), a hand over the cards, the wheel zooms.
  await S.cleanAll(game);
  await sleep(3500);
  await game.page.evaluate(() => {
    const s = window.roomFlip.session;
    const slot = s.activeOrder.activeSlot;
    const zone = s.roomView(slot).zones[0];
    const o = zone.options.find((o) => o.kind === 'open');
    if (o) s.selectVariant(slot, o.variantId);
  });
  await sleep(2500);
  const stageAt = await game.page.evaluate(() => {
    const room = window.__audit.game.scene.getScene('Room');
    return { x: room.stage.x, want: room.grid.anchor.furnish.x - 180 };
  });
  const card = await game.page.evaluate(() => {
    const g = window.__audit.game.scene.getScene('Room').grid.cards;
    return { x: g.slots[0].x + g.w / 2, y: g.slots[0].y + 37 };
  });
  const overCard = await pageOf(game, card.x, card.y);
  await game.page.mouse.move(overCard.x, overCard.y, { steps: 4 });
  await sleep(200);
  const onCard = await cursor(game);
  const overRoom = await pageOf(game, 365, 230);
  await game.page.mouse.move(overRoom.x, overRoom.y, { steps: 4 });
  await sleep(200);
  const offCard = await cursor(game);
  const scale = () =>
    game.page.evaluate(() => window.__audit.game.scene.getScene('Room').stage.scaleX);
  for (let i = 0; i < 3; i++) await game.page.mouse.wheel(0, -100);
  await sleep(500);
  const zoomed = await scale();
  await shot('wheel', '1280×720: комната приближена колесом мыши');
  for (let i = 0; i < 10; i++) await game.page.mouse.wheel(0, 100);
  await sleep(500);
  const back = await scale();
  rows.push(
    row(
      'Р8c: мышь в обстановке',
      '1280×720: комната сдвинута влево (фокус x 365), над карточкой курсор-рука, над комнатой нет; колесо приближает комнату и возвращает к общему плану (1,0–2,0)',
      Math.abs(stageAt.x - stageAt.want) < 0.5 &&
        onCard === 'pointer' &&
        offCard !== 'pointer' &&
        zoomed > 1.3 &&
        zoomed <= 2 &&
        Math.abs(back - 1) < 0.01,
      `комната сдвинута на ${stageAt.x.toFixed(0)} (нужно ${stageAt.want}); курсор над карточкой ${onCard}, над комнатой ${offCard}; колесо: 3 щелчка ${zoomed.toFixed(2)}, назад ${back.toFixed(2)}`,
    ),
  );
  rows.push(await turnRows('furnish'));

  // An order of two rooms: its two wipes, each with the room's label over the room on the left.
  let two = false;
  for (let i = 0; i < 16 && !two; i++) {
    // The order of the hub is started by the session (no room on screen) and played to its end.
    await game.page.evaluate(() => {
      const s = window.roomFlip.session;
      if (!s.activeOrder) s.startOrder();
    });
    await S.playOrders(game, 1);
    await reloadRelease(game);
    await sleep(2500);
    two = await game.page.evaluate(() => {
      const s = window.roomFlip.session;
      const order = s.activeOrder?.order ?? s.peekNextOrder();
      return (order?.rooms?.length ?? 0) > 1;
    });
  }
  if (!two) {
    rows.push(
      row('Р8c: две комнаты', '1280×720: заказ на две комнаты', false, 'за 16 заказов не выпал'),
    );
  } else {
    const chips = [];
    // The first room cleaned and furnished by the session, closed by «Готово»; the hub rides to
    // the second one, which is closed the same way: the result's two wipes follow.
    const { enterRoom } = await import('./scenarios.mjs');
    if (
      !(await game.page.evaluate(() => window.__audit.game.scene.getScene('Room').sys.isActive()))
    )
      await enterRoom(game);
    await S.waitScene(game, 'Room', { settleMs: 3000 });
    await S.cleanAll(game);
    await sleep(2500);
    await S.pickAll(game);
    await sleep(2500);
    await tapUntil(
      () => S.tapLabel(game, /btn-done/, 0),
      () => game.page.evaluate(() => window.__audit.game.scene.getScene('Hub').sys.isActive()),
      '«Готово» первой комнаты',
      { waitMs: 4000 },
    );
    await game.page.waitForFunction(
      () => window.__audit.game.scene.getScene('Room').sys.isActive(),
      null,
      { timeout: 60000 },
    );
    await S.waitScene(game, 'Room', { settleMs: 3000 });
    await S.cleanAll(game);
    await sleep(2500);
    await S.pickAll(game);
    await sleep(2500);
    await tapUntil(
      () => S.tapLabel(game, /btn-done/, 0),
      () => game.page.evaluate(() => window.__audit.game.scene.getScene('Room').finished === true),
      '«Готово» второй комнаты',
      { waitMs: 4000 },
    );
    // The label of each wipe: where it stands, caught while it shows.
    for (let t = 0; t < 60; t++) {
      const chip = await game.page.evaluate(() => {
        const room = window.__audit.game.scene.getScene('Room');
        const found = room.children.list.find(
          (o) =>
            o.type === 'Container' && o.depth === 1001 && o.alpha > 0.5 && o.list?.length === 2,
        );
        return found ? { x: found.x, y: found.y } : null;
      });
      if (chip && !chips.some((c) => c.n === chips.length)) {
        chips.push({ ...chip, n: chips.length });
        await shot(
          `two-rooms-wipe-${chips.length}`,
          `1280×720: шторка ${chips.length} из 2 с меткой комнаты`,
        );
        await sleep(1200);
      }
      if (chips.length >= 2) break;
      await sleep(100);
    }
    await waitResultButtons(game);
    await sleep(2000);
    await shot('two-rooms-result', '1280×720: итог заказа на две комнаты');
    rows.push(
      row(
        'Р8c: две комнаты',
        '1280×720: две шторки, метка комнаты над комнатой слева (§21.7: 230, 66), потом итог',
        chips.length === 2 && chips.every((c) => c.x === 230 && c.y === 66),
        `меток: ${chips.length}${chips.length ? ` в ${chips.map((c) => `(${c.x}, ${c.y})`).join(', ')}` : ''}`,
      ),
    );
  }
  rows.push(...(await pageRows(game, '1280×720, комната сыграна')));
  await game.context.close();
  return { rows, shots };
}

/** Р8c: every window of the list, then the landscape room played. */
export async function roomLandscape(browser, url, shotDir, sizes) {
  const rows = [];
  const shots = [];
  for (const viewport of sizes) {
    const result = await roomOn(browser, url, viewport, shotDir);
    rows.push(...result.rows);
    shots.push(...result.shots);
  }
  const played = await roomPlayed(browser, url, shotDir);
  rows.push(...played.rows);
  shots.push(...played.shots);
  return { rows, shots };
}
