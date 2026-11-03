// Store screenshots (Р4b): the shipped build plays one order of a fixed scenario, and at each moment
// of it the same frame is taken in every store format. Only the game's own pixels: the page is
// resized, the frame is screenshotted, nothing is drawn over it.
import sharp from 'sharp';
import { sleep } from '../feel-audit/browser.mjs';
import * as S from '../feel-audit/states.mjs';
import { frame, frameProblems, sideProblems, tapBase, tapUntil } from '../release-audit/checks.mjs';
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
async function showAs(game, format) {
  await game.page.setViewportSize({ width: format.width, height: format.height });
  await sleep(1500);
  const f = await frame(game);
  const problems = frameProblems(f);
  if (problems.length) throw new Error(`${format.id}: ${problems.join('; ')}`);
  let png = await game.page.screenshot();
  if (format === HOME) return png;
  // The page follows the frame's edges softly (backdropFadeMs): shoot until the sides stop changing.
  let strip = await sideStrip(png, f);
  for (let i = 0; i < 10; i++) {
    await sleep(700);
    const next = await game.page.screenshot();
    const nextStrip = await sideStrip(next, f);
    png = next;
    if (nextStrip.equals(strip)) break;
    strip = nextStrip;
  }
  // Not black, a flat fill (YouTube Playables). Whether the fill continues the frame's edge is the
  // release audit's check of the start screen; a room with its tray at the edge is not held to it.
  const sides = (await sideProblems(png, f)).problems.filter((p) => !/continues the frame/.test(p));
  if (sides.length) throw new Error(`${format.id}: sides ${sides.join('; ')}`);
  return png;
}

/** The columns of the page next to the frame, left and right: what the sides show. */
async function sideStrip(png, f) {
  const left = Math.max(0, Math.floor(f.x) - 3);
  const right = Math.min(f.vw - 1, Math.ceil(f.x + f.w) + 2);
  const columns = await Promise.all(
    [left, right].map((x) =>
      sharp(png).extract({ left: x, top: 0, width: 1, height: f.vh }).raw().toBuffer(),
    ),
  );
  return Buffer.concat(columns);
}

/** No dev panel on the page (the build is production; this checks the page itself). */
async function assertNoDevPanel(game) {
  const found = await game.page.evaluate(() => document.getElementById('dev-panel') !== null);
  if (found) throw new Error('the dev panel is on the page: build with npm run build');
}

/** One moment in every format; the page goes back to the home format for the next taps. */
async function capture(game, moment, frames) {
  await assertNoDevPanel(game);
  for (const format of FORMATS) {
    frames.push({ moment, format, png: await showAs(game, format) });
  }
  await game.page.setViewportSize({ width: HOME.width, height: HOME.height });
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
      const cam = hub.cameras.main;
      // Camera to the 360 x 640 base: the canvas is drawn at RENDER_ZOOM 2.
      return {
        x: ((m.tx - cam.scrollX - cam.width / 2) * cam.zoom + cam.width / 2) / 2,
        y: ((m.ty - cam.scrollY - cam.height / 2) * cam.zoom + cam.height / 2) / 2,
      };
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
  const frames = [];
  const game = await openRelease(browser, url, {
    viewport: { width: HOME.width, height: HOME.height },
    // A short ad: the interstitial after "Next" is not shot, only waited for.
    bridge: { adMs: 400 },
  });
  try {
    await S.waitOrder(game);
    await sleep(3000);
    await S.playOrders(game, SCENARIO.ordersBefore);
    await reloadRelease(game);
    await S.waitScene(game, 'Hub', { settleMs: 4000 });
    await capture(game, 'hub', frames);

    await enterRoom(game);
    const order = await game.page.evaluate(() => {
      const s = window.roomFlip.session;
      const v = s.roomView(s.activeOrder.activeSlot);
      return `${v.clientNameKey}, ${v.roomTypeId}, стиль ${v.wishStyleId}, seed ${v.orderSeed}`;
    });
    await capture(game, 'before', frames);
    const missing = await clean(game, SCENARIO.cleanedForShot);
    if (missing) throw new Error(missing);
    await sleep(3000);
    await capture(game, 'cleaning', frames);

    await clean(game, null);
    await sleep(4000);
    await furnish(game, SCENARIO.zonesForShot);
    // The camera has come close to the next zone: "−" back to the whole room, the tray stays.
    await zoomOutFully(game);
    await capture(game, 'furnishing', frames);

    await furnish(game, 99);
    await zoomOutFully(game);
    await capture(game, 'after', frames);

    await tapUntil(
      () => S.tapLabel(game, /btn-done/, 0),
      () => roomScene(game, 'room.finished === true'),
      '«Готово»',
      { waitMs: 4000 },
    );
    await waitResultButtons(game);
    // The coins have flown to the counter and the stars have landed.
    await sleep(3000);
    await capture(game, 'result', frames);
    return { frames, order, errors: [...game.errors], outside: [...game.outside] };
  } finally {
    await game.context.close();
  }
}
