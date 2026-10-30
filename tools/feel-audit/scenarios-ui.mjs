// Touch targets of every screen: one pass of the game through its UI states, a real tap between them.
import { openGame, sleep, tap } from './browser.mjs';
import { auditTargets } from './targets.mjs';
import { installProbe, readProbe } from './probe.mjs';
import * as S from './states.mjs';

/** @returns {Promise<{ rows: object[], problems: string[], errors: string[] }>} */
export async function auditScreens(browser, url) {
  const game = await openGame(browser, url);
  const rows = [];
  const problems = [];
  const check = async (state, modal = false) => {
    const r = await auditTargets(game, state, { modal });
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

  // Catalog sheet over the room (a locked card), with coins so that its buttons are alive.
  await game.page.evaluate(() => window.roomFlip.session.grantCoins(5000));
  await S.tapLabel(game, /card-lock/, 0);
  await sleep(2500);
  await check('каталог (шторка)', true);
  await S.tapLabel(game, /btn-primary/, 0);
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
  // "Next" → the hub (the interstitial after every second order is the dev ad: it passes by itself).
  await S.tapLabel(game, /btn-primary/, 0);
  await S.waitScene(game, 'Hub', { settleMs: 4000 });
  await check('хаб');
  // The gear: the settings panel over the hub.
  await tap(game, 338, 26);
  await sleep(1500);
  await check('настройки (шторка)', true);
  const probe = await game.page.evaluate(readProbe);
  await game.context.close();
  return { rows, problems, errors: game.errors, probe };
}
