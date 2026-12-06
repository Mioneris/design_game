// Store screenshots (Р4b): the shipped build plays one order of a fixed scenario, and at each moment
// of it the same frame is taken in every store format. Only the game's own pixels: the page is
// resized, the frame is screenshotted, nothing is drawn over it.
import sharp from 'sharp';
import { sleep } from '../feel-audit/browser.mjs';
import * as S from '../feel-audit/states.mjs';
import {
  beyondProblems,
  frame,
  frameProblems,
  tapBase,
  tapUntil,
} from '../release-audit/checks.mjs';
import { ROOM_CROP } from './covers.mjs';
import { openRelease, reloadRelease } from '../release-audit/harness.mjs';

/** Store formats: the page is this size and the screenshot is the page (deviceScaleFactor 1). */
export const FORMATS = [
  { id: 'portrait', width: 1080, height: 1920 },
  { id: 'desktop', width: 1920, height: 1080 },
  { id: 'square', width: 800, height: 800 },
];
/** Taps go to the game with the page in this format: the canvas then fills the page from (0, 0). */
const HOME = FORMATS[0];
/**
 * Р8d: the scenario is played twice, each time in the page size of its formats, so that every
 * screen is in the layout of its window from the start: the portrait pass (1080 × 1920 and the
 * square, both portrait windows; the covers' bare frames), and the landscape pass (1920 × 1080,
 * STYLE §21). A screen built in one mode is not shot in the other (the result is not rebuilt
 * while it plays, Р8c).
 */
const PASSES = [
  { home: HOME, formats: FORMATS.filter((f) => f.width <= f.height), bare: true },
  { home: FORMATS[1], formats: FORMATS.filter((f) => f.width > f.height), bare: false },
];

/**
 * The scenario. A new save on the mock Bridge: the orders come in their fixed order (manual orders,
 * then the generator by seed), so every run plays the same order in the same room.
 */
export const SCENARIO = {
  /** Orders played through the session first: order 1 is the tutorial (finger and captions on it). */
  ordersBefore: 1,
  /**
   * Dirt cleaned before the cleaning shot (task ids of the order's room, the domain's seeded
   * layout): the trash and two stains, the walls and the floor still old. The hint of the
   * wallpaper gesture is on screen, as for a player who meets it for the first time.
   */
  cleanedForShot: [
    'trash_1',
    'trash_2',
    'trash_3',
    'trash_4',
    'trash_5',
    'stain_1',
    'stain_2',
    'furniture:old-chair',
  ],
  /** Zones furnished (in the client's style) before the furnishing shot. */
  zonesForShot: 5,
};

/**
 * Store moments, in the order of the listing. `store: false` frames are for the covers only (the
 * room before the cleaning and furnished, both on the room's overview).
 */
export const MOMENTS = [
  { id: 'hub', store: true, caption: 'хаб: дом, заказ клиента' },
  { id: 'before', store: false, caption: 'комната до уборки (для обложки)' },
  { id: 'cleaning', store: true, caption: 'уборка: часть грязи убрана' },
  {
    id: 'furnishing',
    store: true,
    caption: 'обстановка: лоток вариантов, 5 из 7 зон в стиле клиента, общий план',
  },
  { id: 'after', store: false, caption: 'комната обставлена, общий план (для обложки)' },
  { id: 'result', store: true, caption: 'итог: звёзды и монеты' },
];

/** The "−" of the room's zoom buttons (layout.ts SCREEN.zoomButtons), base px. */
const ZOOM_OUT = { x: 330, y: 196 };

const roomScene = (game, expression) =>
  game.page.evaluate(
    (body) => new Function('room', body)(window.__audit.game.scene.getScene('Room')),
    `return ${expression};`,
  );

/** The page in this format, settled: the frame fits it, and the painted sides have caught up. */
async function showAs(game, format, home = HOME) {
  await game.page.setViewportSize({ width: format.width, height: format.height });
  await sleep(1500);
  const f = await frame(game);
  const problems = frameProblems(f);
  if (problems.length) throw new Error(`${format.id}: ${problems.join('; ')}`);
  const png = await game.page.screenshot();
  if (format === home) return png;
  // Р8a: the canvas draws the scene past the frame; not black, no gaps (YouTube Playables). Whether
  // it continues the frame's edge is the release audit's check; a room with its tray at the edge is
  // not held to it.
  const beyond = (await beyondProblems(png, f)).problems.filter(
    (p) => !/continues the frame/.test(p),
  );
  if (beyond.length) throw new Error(`${format.id}: past the frame ${beyond.join('; ')}`);
  return png;
}

/** No dev panel on the page (the build is production; this checks the page itself). */
async function assertNoDevPanel(game) {
  const found = await game.page.evaluate(() => document.getElementById('dev-panel') !== null);
  if (found) throw new Error('the dev panel is on the page: build with npm run build');
}

/**
 * Hides everything of the Room scene but the room itself (its `stage` container): the HUD, the tray,
 * the client's bubble, the hints, the buttons. In the stage the highlight ring (the only Graphics
 * there) goes too. Returns what stays visible, to check; `restore` puts the scene back.
 */
function hideUi(game) {
  return game.page.evaluate(() => {
    const room = window.__audit.game.scene.getScene('Room');
    const hidden = [];
    const hide = (o) => {
      if (!o.visible) return;
      o.setVisible(false);
      hidden.push(o);
    };
    for (const o of room.children.list) if (o !== room.stage) hide(o);
    for (const o of room.stage.list) if (o.type === 'Graphics') hide(o);
    window.__auditHidden = hidden;
    const left = room.children.list.filter((o) => o.visible && o !== room.stage);
    return left.map((o) => `${o.type}:${o.name || '-'}`);
  });
}

function showUi(game) {
  return game.page.evaluate(() => {
    for (const o of window.__auditHidden ?? []) o.setVisible(true);
    window.__auditHidden = [];
  });
}

/**
 * The bare frame has nothing of the UI: outside the room's crop of the cover, and on a ring of this
 * width inside it, the frame is one flat colour (the yard); the same places of the frame with the UI
 * are not (the check can see UI). Returns the problems.
 */
const RING = 8;
async function bareProblems(bare, withUi) {
  const flat = async (png) => {
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    const { x, y, w, h } = ROOM_CROP;
    const inner = { x: x + RING, y: y + RING, w: w - 2 * RING, h: h - 2 * RING };
    const yard = [data[0], data[1], data[2]];
    let off = 0;
    for (let py = 0; py < info.height; py++) {
      for (let px = 0; px < info.width; px++) {
        const inside =
          px >= inner.x && px < inner.x + inner.w && py >= inner.y && py < inner.y + inner.h;
        if (inside) continue;
        const i = (py * info.width + px) * info.channels;
        if (data[i] !== yard[0] || data[i + 1] !== yard[1] || data[i + 2] !== yard[2]) off++;
      }
    }
    return off;
  };
  const problems = [];
  const bareOff = await flat(bare);
  if (bareOff > 0)
    problems.push(
      `${bareOff} px outside the room's crop (or on its ${RING}-px ring) are not the yard's colour`,
    );
  if ((await flat(withUi)) === 0)
    problems.push('the check is blind: the frame with the UI is flat too');
  return problems;
}

/** A moment for the covers only: the room alone, no UI, in the portrait format (the covers cut it from there). */
async function captureBare(game, moment, frames, pass) {
  if (!pass.bare) return;
  await assertNoDevPanel(game);
  const withUi = await showAs(game, HOME);
  const left = await hideUi(game);
  try {
    if (left.length) throw new Error(`${moment}: the UI is still there: ${left.join(', ')}`);
    await sleep(500);
    const png = await showAs(game, HOME);
    const problems = await bareProblems(png, withUi);
    if (problems.length) {
      await sharp(png).toFile(`.cache/store-shots-bare-${moment}.png`);
      throw new Error(`${moment}: ${problems.join('; ')}`);
    }
    frames.push({ moment, format: HOME, png });
  } finally {
    await showUi(game);
  }
}

/** One moment in every format of the pass; the page goes back to its home format for the next taps. */
async function capture(game, moment, frames, pass) {
  await assertNoDevPanel(game);
  for (const format of pass.formats) {
    frames.push({ moment, format, png: await showAs(game, format, pass.home) });
  }
  await game.page.setViewportSize({ width: pass.home.width, height: pass.home.height });
  await sleep(1000);
}

/** From the hub into the room of the order: a checked tap on the order's mark. */
async function enterRoom(game) {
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
      if (!mark) throw new Error('order mark not found in the hub');
      await tapBase(game, mark.x, mark.y);
    },
    () => roomScene(game, 'room.sys.isActive()'),
    'метка заказа',
    { waitMs: 5000 },
  );
  await S.waitScene(game, 'Room', { settleMs: 4000 });
  await S.waitOrder(game);
}

/** Cleans these tasks of the room on screen (all of them when `ids` is null), as the gestures report them. */
function clean(game, ids) {
  return game.page.evaluate((list) => {
    const s = window.roomFlip.session;
    const slot = s.activeOrder.activeSlot;
    const tasks = s.roomView(slot).tasks;
    const missing = (list ?? []).filter((id) => !tasks.some((t) => t.id === id));
    if (missing.length) return `no such tasks: ${missing.join(', ')}`;
    for (const t of tasks)
      if (!t.done && (!list || list.includes(t.id))) s.reportCleaning(slot, t.id, 1);
    return null;
  }, ids);
}

/** Picks, zone by zone, the client's style for the first `count` zones (a trial counts), as the tray does. */
async function furnish(game, count) {
  for (let k = 1; k <= count; k++) {
    const problem = await game.page.evaluate((n) => {
      const s = window.roomFlip.session;
      const slot = s.activeOrder.activeSlot;
      const view = s.roomView(slot);
      const zone = view.zones[n - 1];
      if (!zone) return null;
      const wished = zone.options.find(
        (o) => o.styleId === view.wishStyleId && (o.kind === 'open' || o.kind === 'trial'),
      );
      if (!wished) return `zone ${zone.zoneId}: no open look in ${view.wishStyleId}`;
      if (zone.selectedVariantId !== wished.variantId) s.selectVariant(slot, wished.variantId);
      return null;
    }, k);
    if (problem) throw new Error(problem);
    // The parcel opens and the camera moves to the next zone, as after a tap on a card.
    await sleep(2500);
  }
}

/** Real taps on "−" until the room camera is back on the overview. */
async function zoomOutFully(game) {
  for (let i = 0; i < 4 && (await roomScene(game, 'room.roomCamera.state.canZoomOut')); i++) {
    await tapBase(game, ZOOM_OUT.x, ZOOM_OUT.y);
    await sleep(1200);
  }
  if (await roomScene(game, 'room.roomCamera.state.canZoomOut'))
    throw new Error('the room camera did not come back to the overview');
  await sleep(2000);
}

/** Waits for the result screen to offer its buttons (the sequence of stars and coins is over). */
async function waitResultButtons(game) {
  for (let i = 0; i < 40; i++) {
    if ((await S.findTargets(game, /btn-primary/)).length > 0) return;
    await sleep(500);
  }
  throw new Error('the result screen has no "Next"');
}

/**
 * Plays the scenario on a fresh page and returns every frame: { moment, format, png }, plus what the
 * page saw (console errors, requests outside the origin) and the order shot.
 */
export async function playAndShoot(browser, url) {
  const runs = [];
  for (const pass of PASSES) runs.push(await playPass(browser, url, pass));
  const [first] = runs;
  // The same save on the same mock: both passes play the same order, or the shots do not match.
  if (runs.some((r) => r.order !== first.order))
    throw new Error(`the passes played different orders: ${runs.map((r) => r.order).join(' / ')}`);
  return {
    frames: runs.flatMap((r) => r.frames),
    order: first.order,
    orders: runs.map((r) => r.order),
    errors: runs.flatMap((r) => r.errors),
    outside: runs.flatMap((r) => r.outside),
  };
}

/** One pass of the scenario in the page size of `pass.home`. */
async function playPass(browser, url, pass) {
  const frames = [];
  const game = await openRelease(browser, url, {
    viewport: { width: pass.home.width, height: pass.home.height },
    // A short ad: the interstitial after "Next" is not shot, only waited for.
    bridge: { adMs: 400 },
  });
  try {
    await S.waitOrder(game);
    await sleep(3000);
    await S.playOrders(game, SCENARIO.ordersBefore);
    await reloadRelease(game);
    await S.waitScene(game, 'Hub', { settleMs: 4000 });
    await capture(game, 'hub', frames, pass);

    await enterRoom(game);
    const order = await game.page.evaluate(() => {
      const s = window.roomFlip.session;
      const v = s.roomView(s.activeOrder.activeSlot);
      return `${v.clientNameKey}, ${v.roomTypeId}, стиль ${v.wishStyleId}, seed ${v.orderSeed}`;
    });
    await captureBare(game, 'before', frames, pass);
    const missing = await clean(game, SCENARIO.cleanedForShot);
    if (missing) throw new Error(missing);
    await sleep(3000);
    await capture(game, 'cleaning', frames, pass);

    await clean(game, null);
    await sleep(4000);
    await furnish(game, SCENARIO.zonesForShot);
    // The camera has come close to the next zone: "−" back to the whole room, the tray stays.
    await zoomOutFully(game);
    await capture(game, 'furnishing', frames, pass);

    await furnish(game, 99);
    await zoomOutFully(game);
    await captureBare(game, 'after', frames, pass);

    await tapUntil(
      () => S.tapLabel(game, /btn-done/, 0),
      () => roomScene(game, 'room.finished === true'),
      '«Готово»',
      { waitMs: 4000 },
    );
    await waitResultButtons(game);
    // The coins have flown to the counter and the stars have landed.
    await sleep(3000);
    await capture(game, 'result', frames, pass);
    return { frames, order, errors: [...game.errors], outside: [...game.outside] };
  } finally {
    await game.context.close();
  }
}
