// Drives the game into the states the audit looks at: through the session API where the road is long,
// through real taps where the tap itself is what is checked.
import { sleep, tap } from './browser.mjs';

export const waitOrder = (game) =>
  game.page.waitForFunction(() => window.roomFlip.session.activeOrder, null, { timeout: 90000 });

export const activeScene = (game) =>
  game.page.evaluate(() =>
    window.roomFlip.game.scene.scenes
      .filter((s) => s.sys.isActive())
      .map((s) => s.sys.settings.key)
      .join(','),
  );

/** Waits until the named scene is the active one and the camera has settled (no veil). */
export async function waitScene(game, key, { settleMs = 1500 } = {}) {
  await game.page.waitForFunction(
    (k) => window.roomFlip.game.scene.getScene(k)?.sys.isActive(),
    key,
    { timeout: 60000 },
  );
  await sleep(settleMs);
}

/** All tasks of the room being played done (the tray comes up). */
export function cleanAll(game) {
  return game.page.evaluate(() => {
    const s = window.roomFlip.session;
    const slot = s.activeOrder.activeSlot;
    for (const t of s.roomView(slot).tasks) if (!t.done) s.reportCleaning(slot, t.id, 1);
  });
}

/** The first open look in every zone of the room being played. */
export function pickAll(game) {
  return game.page.evaluate(() => {
    const s = window.roomFlip.session;
    const slot = s.activeOrder.activeSlot;
    for (const z of s.roomView(slot).zones) {
      const o = z.options.find((o) => o.kind === 'open');
      if (o) s.selectVariant(slot, o.variantId);
    }
  });
}

/** Plays whole orders through the API (cleaning, looks, finish) so the next one is the one wanted. */
export function playOrders(game, count) {
  return game.page.evaluate(async (n) => {
    const s = window.roomFlip.session;
    for (let i = 0; i < n; i++) {
      let guard = 0;
      while (s.activeOrder && guard++ < 4) {
        const slot = s.activeOrder.activeSlot;
        for (const t of s.roomView(slot).tasks) s.reportCleaning(slot, t.id, 1);
        for (const z of s.roomView(slot).zones) {
          const o = z.options.find((o) => o.kind === 'open');
          if (o) s.selectVariant(slot, o.variantId);
        }
        if (s.roomView(slot).isLastRoom) {
          s.finishOrder();
          break;
        }
        s.finishRoom();
      }
    }
    await s.flush();
  }, count);
}

/** A new page on the saved game (the same context keeps localStorage): the hub shows the next order. */
export async function reload(game) {
  await game.page.reload();
  await game.page.waitForFunction(
    () =>
      window.roomFlip?.game?.scene?.scenes?.some(
        (s) => s.sys.isActive() && ['Hub', 'Room'].includes(s.sys.settings.key),
      ),
    null,
    { timeout: 90000 },
  );
}

/** From the hub into the room of the order: the tap on the order's mark, then the zoom. */
export async function enterRoomFromHub(game) {
  await waitScene(game, 'Hub', { settleMs: 2500 });
  const mark = await game.page.evaluate(() => {
    const hub = window.roomFlip.game.scene.getScene('Hub');
    const find = (list) => {
      for (const o of list) {
        if (o.input?.enabled && /order-mark/.test(o.frame?.name ?? '')) return o;
        if (o.list) {
          const f = find(o.list);
          if (f) return f;
        }
      }
      return null;
    };
    const o = find(hub.children.list);
    if (!o) return null;
    const m = o.getWorldTransformMatrix();
    const cam = hub.cameras.main;
    // Canvas pixels to CSS px (Р8a: the canvas's pixels follow the window and its DPR).
    const canvas = window.roomFlip.game.canvas;
    const k = canvas.getBoundingClientRect().width / canvas.width;
    return {
      x: ((m.tx - cam.scrollX - cam.width / 2) * cam.zoom + cam.width / 2) * k,
      y: ((m.ty - cam.scrollY - cam.height / 2) * cam.zoom + cam.height / 2) * k,
    };
  });
  if (!mark) throw new Error('order mark not found in the hub');
  await tap(game, mark.x, mark.y);
  await waitScene(game, 'Room', { settleMs: 3000 });
  await waitOrder(game);
}

/** The interactive objects on screen whose label matches, smallest area first. */
export async function findTargets(game, pattern) {
  const { listTargets } = await import('./browser.mjs');
  const all = await game.page.evaluate(listTargets);
  return all
    .filter((t) => t.visible && pattern.test(t.label))
    .sort((a, b) => a.w * a.h - b.w * b.h);
}

/** A real tap on the middle of the nth object whose label matches. */
export async function tapLabel(game, pattern, nth = 0) {
  const found = (await findTargets(game, pattern)).sort((a, b) => a.x - b.x || a.y - b.y)[nth];
  if (!found) throw new Error(`no target ${pattern} #${nth}`);
  await tap(game, found.x + found.w / 2, found.y + found.h / 2);
  return found;
}
