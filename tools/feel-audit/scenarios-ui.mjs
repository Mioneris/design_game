// Touch targets of every screen: one pass of the game through its UI states, a real tap between them.
import { openGame, sleep, tap, VIEWPORT } from './browser.mjs';
import { auditTargets } from './targets.mjs';
import { installProbe, readProbe } from './probe.mjs';
import * as S from './states.mjs';

/** @returns {Promise<{ rows: object[], problems: string[], errors: string[] }>} */
export async function auditScreens(browser, url) {
  const game = await openGame(browser, url);
  const rows = [];
  const problems = [];
  // Р8c: the same pass in the landscape window (800 × 450) is named so.
  const size = `${VIEWPORT.width}×${VIEWPORT.height}`;
  const where = VIEWPORT.width > VIEWPORT.height ? ` (ландшафт ${size})` : '';
  const wheel = [];
  const check = async (state, modal = false) => {
    const r = await auditTargets(game, `${state}${where}`, { modal });
    rows.push(...r.rows);
    problems.push(...r.problems);
  };
  await game.page.evaluate(installProbe);
  await S.waitOrder(game);
  await sleep(3500);
  await check('комната: уборка');
  await S.cleanAll(game);
  await sleep(3500);
  await check('комната: обстановка');
  wheel.push(...(await auditWheel(game, where)));
  problems.push(...wheel.filter((w) => !w.ok).map((w) => `[колесо] ${w.what}: ${w.result}`));

  // Catalog sheet over the room (a locked card), with coins so that its buttons are alive.
  await game.page.evaluate(() => window.roomFlip.session.grantCoins(5000));
  await S.tapLabel(game, /card-lock/, 0);
  await sleep(2500);
  await check('каталог (шторка)', true);
  // «Закрыть»: the main button of the portrait sheet, the secondary one of the landscape sheet (Р8d,
  // where the rows' «Купить» are the main buttons).
  await S.tapLabel(game, where ? /btn-secondary/ : /btn-primary/, 0);
  await sleep(1500);

  // Ad card → gift card → the sheet of three.
  await S.tapLabel(game, /card-premium/, 0);
  await sleep(3500);
  await S.tapLabel(game, /card-premium/, 0);
  await sleep(2500);
  await check('подарок: выбор из трёх', true);
  await S.tapLabel(game, /card-normal/, 1);
  await sleep(2500);
  await check('подарок: золотая посылка');

  await S.pickAll(game);
  await sleep(3500);
  await check('комната: «Готово»');
  await S.tapLabel(game, /btn-done/, 0);
  await sleep(7000);
  await check('итог');
  // "Next" → the hub (the interstitial after every order is the dev ad: it passes by itself).
  await S.tapLabel(game, /btn-primary/, 0);
  await S.waitScene(game, 'Hub', { settleMs: 4000 });
  await check('хаб');
  // The gear: the settings panel over the hub (where the hub's grid has it in this window).
  const gear = await game.page.evaluate(
    () => window.roomFlip.game.scene.getScene('Hub').frameCamera.layout.hub.settings,
  );
  await tap(game, gear.x, gear.y);
  await sleep(1500);
  await check('настройки (шторка)', true);
  const probe = await game.page.evaluate(readProbe);
  await game.context.close();
  return { rows, problems, errors: game.errors, probe, wheel };
}

/** The room camera's scale now. */
const cameraScale = (game) =>
  game.page.evaluate(() => window.roomFlip.game.scene.getScene('Room').stage.scaleX);

/**
 * Р8c: the mouse wheel over the room zooms it like a pinch (`cameraWheelStep` per notch), within
 * the same limits (1.0-2.0), and back down to the overview; over the tray it does nothing. Real
 * wheel events of the page.
 */
async function auditWheel(game, where) {
  const out = [];
  const grid = await game.page.evaluate(() => {
    const g = window.roomFlip.game.scene.getScene('Room').grid;
    return { window: g.roomWindow, tray: g.tray.panel, anchor: g.anchor.furnish };
  });
  const at = { x: grid.anchor.x, y: grid.anchor.y + 40 };
  await game.page.mouse.move(at.x, at.y);
  const start = await cameraScale(game);
  await game.page.mouse.wheel(0, -100);
  await sleep(400);
  const one = await cameraScale(game);
  for (let i = 0; i < 12; i++) await game.page.mouse.wheel(0, -100);
  await sleep(400);
  const top = await cameraScale(game);
  for (let i = 0; i < 12; i++) await game.page.mouse.wheel(0, 100);
  await sleep(400);
  const bottom = await cameraScale(game);
  out.push({
    what: `колесо над комнатой${where}`,
    ok:
      Math.abs(start - 1) < 0.01 &&
      one > 1.05 &&
      Math.abs(top - 2) < 0.01 &&
      Math.abs(bottom - 1) < 0.01,
    result: `масштаб ${start.toFixed(2)} → вперёд 1 щелчок ${one.toFixed(2)} → 13 щелчков ${top.toFixed(2)} → назад ${bottom.toFixed(2)} (пределы 1,0–2,0)`,
  });
  // Over the tray the wheel is the tray's: the room does not move.
  const tray = { x: grid.tray.x, y: grid.tray.y };
  await game.page.mouse.move(
    Math.min(tray.x, VIEWPORT.width - 5),
    Math.min(tray.y, VIEWPORT.height - 5),
  );
  await game.page.mouse.wheel(0, -300);
  await sleep(400);
  const over = await cameraScale(game);
  out.push({
    what: `колесо над лотком${where}`,
    ok: Math.abs(over - 1) < 0.01,
    result: `масштаб ${over.toFixed(2)}`,
  });
  return out;
}
