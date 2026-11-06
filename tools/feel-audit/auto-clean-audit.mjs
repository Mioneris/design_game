// The auto-clean button (Ф12.16): in every order (Р7: the first one too), not before `autoCleanShowMs`, a 44 × 44 target 8 px
// below the client's bubble, a real tap runs the rewarded ad and cleans the room once; a closed ad changes nothing.
import { sleep, tap, openGame, listTargets } from './browser.mjs';
import * as S from './states.mjs';

const BUTTON = { x: 330, y: 152 };
const BUBBLE_BOTTOM = 122;

/** Page side: what the scene says about the button, and the room it is in. */
const state = () => {
  const scene = window.roomFlip.game.scene.getScene('Room');
  const view = scene.context.session.roomView(scene.slot);
  return {
    visible: scene.autoClean.visible,
    tasksLeft: view.tasksTotal - view.tasksDone,
    clean: view.isCleaned,
  };
};

/** Page side: pretend the room has been cleaned by hand for exactly `ms`, and look again. */
const wait = (ms) => {
  const scene = window.roomFlip.game.scene.getScene('Room');
  scene.cleaningFrom = scene.time.now - ms;
  scene.syncAutoClean(scene.context.session.roomView(scene.slot));
};

export async function auditAutoClean(browser, url) {
  const problems = [];
  const rows = [];
  const check = (ok, text) => {
    rows.push(`| ${text} | ${ok ? 'ок' : '**нет**'} |`);
    if (!ok) problems.push(`[автоуборка] ${text}`);
  };
  const game = await openGame(browser, url);
  try {
    await S.waitScene(game, 'Room', { settleMs: 2500 });
    const feel = await game.page.evaluate(() =>
      window.roomFlip.game.scene.getScene('Room').context.feel.get('autoCleanShowMs'),
    );
    // Р7: the first order is a plain one: the button is there once its time has come.
    await game.page.evaluate(wait, feel + 5000);
    await sleep(300);
    check(
      (await game.page.evaluate(state)).visible,
      'в первом заказе кнопка есть после времени показа (Р7: обычный заказ)',
    );
    await S.playOrders(game, 1);
    await S.reload(game);
    await S.enterRoomFromHub(game);
    await S.waitScene(game, 'Room', { settleMs: 2500 });

    // With a delay the button waits for it; at 0 (decided by Ильяс 31.10.2026) it is there at once.
    if (feel > 1000) {
      check(!(await game.page.evaluate(state)).visible, 'в начале уборки кнопки нет');
      await game.page.evaluate(wait, feel - 1000);
      await sleep(300);
      check(!(await game.page.evaluate(state)).visible, 'за секунду до времени показа кнопки нет');
    }
    await game.page.evaluate(wait, feel + 500);
    await sleep(500);
    check((await game.page.evaluate(state)).visible, `через ${feel} мс уборки кнопка есть`);

    const targets = await game.page.evaluate(listTargets);
    const hit = targets.find(
      (t) =>
        t.visible &&
        Math.abs(t.x + t.w / 2 - BUTTON.x) < 6 &&
        Math.abs(t.y + t.h / 2 - BUTTON.y) < 14,
    );
    check(
      !!hit && hit.w >= 44 && hit.h >= 44,
      `цель нажатия ≥ 44 × 44 (${hit ? `${hit.w.toFixed(0)}×${hit.h.toFixed(0)}` : 'не найдена'})`,
    );
    check(!!hit && hit.y - BUBBLE_BOTTOM >= 8, 'зазор до реплики клиента ≥ 8 px');

    // A closed ad: nothing is cleaned, the button stays and can be tapped again.
    await game.page.evaluate(() => {
      window.roomFlip.ads.nextResult = 'closed';
    });
    const before = await game.page.evaluate(state);
    await tap(game, BUTTON.x, BUTTON.y);
    await sleep(1800);
    const afterClosed = await game.page.evaluate(state);
    check(
      afterClosed.tasksLeft === before.tasksLeft && afterClosed.visible,
      'ролик закрыт: ничего не убрано, кнопка осталась',
    );

    // A watched ad: every task done, the button gone, once.
    await game.page.evaluate(() => {
      window.roomFlip.ads.nextResult = 'watched';
    });
    await tap(game, BUTTON.x, BUTTON.y);
    await sleep(800 + 1500 + 600);
    const done = await game.page.evaluate(state);
    check(done.clean && done.tasksLeft === 0, 'ролик досмотрен: все задачи уборки закрыты');
    await sleep(500);
    check(!(await game.page.evaluate(state)).visible, 'после автоуборки кнопки в комнате нет');
    problems.push(...game.errors.map((e) => `[консоль] автоуборка: ${e}`));
  } finally {
    await game.context.close();
  }
  return { problems, rows };
}
