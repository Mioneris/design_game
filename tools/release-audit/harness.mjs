// Browser side of the release audit (R5): the shipped dist on a mock Bridge, in Playwright.
// The page gets two scripts of the audit: page-probes.js (counters, the sound tap, the game) before
// anything else, and mock-bridge.js instead of playgama-bridge.js. The feel-audit helpers work on
// it, because the audit puts the captured game where they look for it (`window.roomFlip`).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadPlaywright, sleep } from '../feel-audit/browser.mjs';

const PROBES = readFileSync(new URL('./page-probes.js', import.meta.url), 'utf8');
const MOCK_BRIDGE = readFileSync(new URL('./mock-bridge.js', import.meta.url), 'utf8');

/** `vite preview` of dist/ on 127.0.0.1:`port`; resolves with its address once it answers. */
export async function startPreview(port) {
  const child = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'preview',
      '--port',
      String(port),
      '--strictPort',
      '--host',
      '127.0.0.1',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(url)).ok) return { url, stop: () => child.kill() };
    } catch {
      /* not yet */
    }
    await sleep(300);
  }
  child.kill();
  throw new Error('vite preview did not come up');
}

export async function launch() {
  const { chromium } = loadPlaywright();
  try {
    // Sound without a first tap: the audit measures it from the start (3.3.4).
    return await chromium.launch({
      args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
    });
  } catch (error) {
    if (/Executable doesn't exist|browserType\.launch/.test(String(error)))
      throw new Error('no Chromium for Playwright: run `npx playwright install chromium` once', {
        cause: error,
      });
    throw error;
  }
}

/** The platform's storage, kept here so that it outlives a reload of the page (3.2.3). */
export function platformStorage() {
  const values = new Map();
  return {
    values,
    handle(op, keys, list) {
      if (op === 'get') return keys.map((key) => (values.has(key) ? values.get(key) : null));
      if (op === 'set') keys.forEach((key, i) => values.set(key, list[i]));
      if (op === 'delete') keys.forEach((key) => values.delete(key));
      return null;
    },
  };
}

/**
 * A page of the shipped build. `bridge`: options of the mock (language, isAudioEnabled, …);
 * `storage`: a platform storage to share across pages (a new one by default).
 */
export async function openRelease(browser, url, options = {}) {
  const {
    viewport = { width: 360, height: 640 },
    touch = false,
    bridge = {},
    storage = platformStorage(),
  } = options;
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    hasTouch: touch,
    isMobile: touch,
  });
  const origin = new URL(url).origin;
  const outside = [];
  const errors = [];
  context.on('request', (request) => {
    const target = request.url();
    if (/^(data|blob):/.test(target)) return;
    if (new URL(target).origin !== origin) outside.push(target);
  });
  // A real outside request never leaves the machine during the audit.
  await context.route(
    (target) => target.origin !== origin && !/^(data|blob):/.test(target.protocol),
    (route) => route.abort(),
  );
  await context.route('**/playgama-bridge.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: MOCK_BRIDGE }),
  );
  await context.exposeFunction('__auditStorage', (op, keys, list) =>
    storage.handle(op, keys, list),
  );
  await context.addInitScript((bridgeOptions) => (window.__AUDIT_BRIDGE__ = bridgeOptions), bridge);
  await context.addInitScript({ content: PROBES });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  const adTrace = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
    if (message.text().startsWith('[bridge-ads]')) adTrace.push(message.text());
  });
  const game = {
    context,
    page,
    cdp: touch ? await context.newCDPSession(page) : null,
    touch,
    errors,
    /** The game's ad journal (`[bridge-ads]` lines of the console, Р6a). */
    adTrace,
    outside,
    storage,
    viewport,
  };
  await page.goto(url);
  await waitPlayable(game);
  return game;
}

/** The game captured, the hub or the room running, and the `roomFlip` handle the helpers use. */
export async function waitPlayable(game) {
  await game.page.waitForFunction(
    () =>
      window.__audit?.game?.scene?.scenes?.some(
        (s) => s.sys.isActive() && ['Hub', 'Room'].includes(s.sys.settings.key),
      ),
    null,
    { timeout: 90000 },
  );
  await game.page.evaluate(() => {
    const g = window.__audit.game;
    const context = () => g.scene.getScene('Hub').context;
    window.roomFlip = {
      game: g,
      get session() {
        return context().session;
      },
      get runtime() {
        return context().runtime;
      },
      get ads() {
        return context().ads;
      },
    };
  });
}

export async function reloadRelease(game) {
  await game.page.reload();
  await waitPlayable(game);
}

/** The loudest level of the sound reaching the speakers over `ms` (0: silence). */
export async function loudness(game, ms = 1200) {
  let peak = 0;
  for (let waited = 0; waited < ms; waited += 60) {
    peak = Math.max(peak, await game.page.evaluate(() => window.__audit.level()));
    await sleep(60);
  }
  return peak;
}

/** Keys of the scenes running now; `paused` lists those paused. */
export function sceneStates(game) {
  return game.page.evaluate(() =>
    window.__audit.game.scene.scenes
      .filter((s) => s.sys.isActive() || s.sys.isPaused())
      .map((s) => ({ key: s.sys.settings.key, paused: s.sys.isPaused() })),
  );
}

/** What must not change across a pause, a turn of the phone or a reload: the progress. */
export function progress(game) {
  return game.page.evaluate(() => {
    const s = window.roomFlip.session;
    const order = s.activeOrder;
    const room = order ? s.roomView(order.activeSlot) : null;
    return {
      ordersCompleted: s.ordersCompleted,
      balance: s.balance,
      order: order
        ? {
            slot: order.activeSlot,
            tasksDone: room.tasks.filter((t) => t.done).map((t) => t.id),
            looks: room.zones.map((z) => `${z.zoneId}:${z.selectedVariantId ?? '-'}`),
          }
        : null,
    };
  });
}

export const counters = (game) =>
  game.page.evaluate(() => ({
    forbidden: window.__audit.forbidden,
    messages: window.__audit.bridge.messages,
    ads: window.__audit.bridge.ads,
    storage: window.__audit.bridge.storage,
  }));
