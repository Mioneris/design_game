// Browser side of the feel audit: Playwright, the page, real pointer input (mouse and CDP touch)
// and the functions that run inside the page to read the interactive objects of the running game.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';

/**
 * The window of the run. 360 × 640 is the portrait frame at scale 1; Р8c: 800 × 450 is the landscape
 * frame at scale 1, so CSS px are base px in both and the rules of docs/FEEL.md read the same.
 */
export const VIEWPORT = { width: 360, height: 640 };
export const PORTRAIT = { width: 360, height: 640 };
export const LANDSCAPE = { width: 800, height: 450 };

/** Runs the audit in another window from here on (the modules read `VIEWPORT` at each call). */
export function useViewport(size) {
  Object.assign(VIEWPORT, size);
}

/** Playwright is a dev tool; the path may be given by PLAYWRIGHT_NODE_PATH (a node_modules folder). */
export function loadPlaywright() {
  const roots = [
    process.cwd() + '/node_modules',
    process.env.PLAYWRIGHT_NODE_PATH,
    '/opt/node-tools/node_modules',
  ]
    .filter(Boolean)
    .map((root) => (root.endsWith('/') ? root : root + '/'));
  for (const root of roots) {
    if (!existsSync(root + 'playwright')) continue;
    return createRequire(root)('playwright');
  }
  throw new Error(
    'playwright is not installed: npm i, or set PLAYWRIGHT_NODE_PATH to its node_modules',
  );
}

export async function launch() {
  const { chromium } = loadPlaywright();
  try {
    return await chromium.launch({ args: ['--no-sandbox'] });
  } catch (error) {
    // `npm ci` does not download a browser (no install script): on a fresh machine it is one command.
    if (/Executable doesn't exist|browserType\.launch/.test(String(error)))
      throw new Error('no Chromium for Playwright: run `npx playwright install chromium` once', {
        cause: error,
      });
    throw error;
  }
}

/** A page at a fresh first launch. `touch` makes a touch-only context (isMobile). */
export async function openGame(browser, url, { touch = false } = {}) {
  const context = await browser.newContext({
    viewport: { ...VIEWPORT },
    deviceScaleFactor: 1,
    hasTouch: touch,
    isMobile: touch,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.goto(url);
  await page.waitForFunction(
    () =>
      window.roomFlip?.game?.scene?.scenes?.some(
        (s) => s.sys.isActive() && ['Hub', 'Room'].includes(s.sys.settings.key),
      ),
    null,
    { timeout: 90000 },
  );
  const cdp = touch ? await context.newCDPSession(page) : null;
  return { context, page, cdp, errors, touch };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export { sleep };

/** One finger down at the first point, along the others, up at the last. Real events: mouse or CDP touch. */
export async function drag(game, points, { stepMs = 12, endHoldMs = 120 } = {}) {
  const { page, cdp } = game;
  const [first, ...rest] = points;
  if (cdp) {
    const touch = (type, p) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: p.x, y: p.y, id: 1 }],
      });
    await touch('touchStart', first);
    for (const p of rest) {
      await touch('touchMove', p);
      await sleep(stepMs);
    }
    await sleep(endHoldMs);
    await touch('touchEnd', points[points.length - 1]);
  } else {
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    for (const p of rest) {
      await page.mouse.move(p.x, p.y);
      await sleep(stepMs);
    }
    await sleep(endHoldMs);
    await page.mouse.up();
  }
}

export async function tap(game, x, y, holdMs = 40) {
  const { page, cdp } = game;
  if (cdp) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y, id: 1 }],
    });
    await sleep(holdMs);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await sleep(holdMs);
    await page.mouse.up();
  }
}

/** A line of finger positions from a to b, one point per `stepPx`. */
export function line(a, b, stepPx = 6) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / stepPx));
  return Array.from({ length: n + 1 }, (_, i) => ({
    x: a.x + ((b.x - a.x) * i) / n,
    y: a.y + ((b.y - a.y) * i) / n,
  }));
}

// --- code that runs inside the page ---

/** Every interactive object of the active scenes: where its hit area is on the page, in CSS px. */
export function listTargets() {
  const game = window.roomFlip.game;
  const canvas = game.canvas.getBoundingClientRect();
  const k = canvas.width / game.canvas.width;
  const out = [];
  let index = 0;
  for (const scene of game.scene.scenes) {
    if (!scene.sys.isActive()) continue;
    const cam = scene.cameras.main;
    const walk = (object) => {
      if (object.input && object.input.enabled && object.input.hitArea) {
        let visible = true;
        for (let q = object; q; q = q.parentContainer)
          if (!q.visible || q.alpha === 0) visible = false;
        const m = object.getWorldTransformMatrix();
        const h = object.input.hitArea;
        const dx = object.displayOriginX ?? 0;
        const dy = object.displayOriginY ?? 0;
        let pts = null;
        if (h.points) pts = h.points.map((p) => [p.x - dx, p.y - dy]);
        else if (h.radius !== undefined) {
          const r = h.radius;
          pts = [
            [h.x - r - dx, h.y - r - dy],
            [h.x + r - dx, h.y - r - dy],
            [h.x + r - dx, h.y + r - dy],
            [h.x - r - dx, h.y + r - dy],
          ];
        } else if (h.width !== undefined) {
          pts = [
            [h.x - dx, h.y - dy],
            [h.x + h.width - dx, h.y - dy],
            [h.x + h.width - dx, h.y + h.height - dy],
            [h.x - dx, h.y + h.height - dy],
          ];
        }
        if (pts) {
          const css = pts.map(([x, y]) => {
            const wx = m.tx + m.a * x + m.c * y;
            const wy = m.ty + m.b * x + m.d * y;
            const cx = (wx - cam.scrollX - cam.width / 2) * cam.zoom + cam.width / 2;
            const cy = (wy - cam.scrollY - cam.height / 2) * cam.zoom + cam.height / 2;
            return [cx * k, cy * k];
          });
          const xs = css.map((c) => c[0]);
          const ys = css.map((c) => c[1]);
          let label = object.texture?.key
            ? `${object.texture.key}/${object.frame?.name ?? ''}`.replace('atlas:', '')
            : object.type;
          if (object.input.hitArea.radius !== undefined) label += ' (circle)';
          out.push({
            id: index,
            scene: scene.sys.settings.key,
            label,
            type: object.type,
            visible,
            x: Math.min(...xs),
            y: Math.min(...ys),
            w: Math.max(...xs) - Math.min(...xs),
            h: Math.max(...ys) - Math.min(...ys),
            depth: object.depth,
          });
          object.__auditTarget = index++;
        }
      }
      if (object.list) object.list.forEach((child) => walk(child));
    };
    scene.children.list.forEach((child) => walk(child));
  }
  return out;
}

/** The interactive object on top at a page point, as the id `listTargets` gave it (null: none). */
export function topAt(points) {
  const game = window.roomFlip.game;
  const canvas = game.canvas.getBoundingClientRect();
  const k = game.canvas.width / canvas.width;
  const results = [];
  for (const [x, y] of points) {
    let hit = null;
    for (const scene of game.scene.scenes) {
      if (!scene.sys.isActive()) continue;
      const pointer = scene.input.activePointer;
      const saved = [pointer.x, pointer.y];
      pointer.x = x * k;
      pointer.y = y * k;
      // As a real press does: the objects under the point, the topmost first.
      const list = scene.input.sortGameObjects(
        scene.input.hitTestPointer(pointer).slice(),
        pointer,
      );
      pointer.x = saved[0];
      pointer.y = saved[1];
      if (list.length) {
        hit = list[0].__auditTarget ?? -1;
        break;
      }
    }
    results.push(hit);
  }
  return results;
}
