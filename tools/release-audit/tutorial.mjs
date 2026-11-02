// 3.5 / rule 3.1.3: the first launch is played by doing what the finger of the hint shows, never by
// reading its caption. The script asks the hint where its finger works (the gesture it animates),
// repeats that gesture with a real touch, and takes a picture of every new step.
import { drag, line, sleep, tap } from '../feel-audit/browser.mjs';
import * as S from '../feel-audit/states.mjs';
import { frame, row } from './checks.mjs';
import { openRelease } from './harness.mjs';

/** Steps in a row without any progress before the run gives up. */
const STUCK_AFTER = 20;
/** The tray's cards (layout.ts SCREEN.cards): where the hint's pick finger lands. */
const CARDS = { left: 18, gap: 9, w: 66, top: 474 };
/** Rubbing over a stain: half the width of the zigzag, base px. */
const RUB = 22;

/** The hint's step and the gesture its finger shows now, in base (360 × 640) coordinates. */
const readHint = (game) =>
  game.page.evaluate(() => {
    const room = window.__audit.game.scene.getScene('Room');
    if (!room?.sys.isActive()) return { scene: 'not-room' };
    const hint = room.hint;
    return {
      scene: 'Room',
      step: hint?.step ?? null,
      fingerShown: (hint?.finger?.alpha ?? 0) > 0,
      gesture: hint?.step ? hint.resolve() : null,
      /** The card the hint would point at (the first open one of the active zone); -1: none. */
      pickIndex: hint?.target?.pickIndex ?? -1,
      cleaned: hint?.target?.view?.isCleaned ?? false,
      finished: room.finished === true,
    };
  });

export async function tutorial(browser, url, shotDir) {
  const rows = [];
  const shots = [];
  const game = await openRelease(browser, url, { touch: true });
  await S.waitOrder(game);
  const f = await frame(game);
  const k = f.w / 360;
  const page = (p) => ({ x: f.x + p.x * k, y: f.y + p.y * k });
  const seen = [];
  let last = null;
  let same = 0;
  let steps = 0;
  try {
    for (steps = 0; steps < 120; steps++) {
      await sleep(400);
      let hint = await readHint(game);
      if (hint.finished || hint.scene !== 'Room') break;
      if (!hint.step && hint.cleaned && hint.pickIndex >= 0) {
        // The hint teaches the pick once (tutorial.ts: only while nothing is chosen); the other
        // zones are picked with the gesture just learned: a tap on the first open card.
        const at = page({
          x: CARDS.left + hint.pickIndex * (CARDS.w + CARDS.gap) + CARDS.w / 2,
          y: CARDS.top + 37,
        });
        await tap(game, at.x, at.y);
        if (seen.at(-1) !== 'pick (сам)') seen.push('pick (сам)');
        same = 0;
        await sleep(1200);
        continue;
      }
      if (!hint.step) {
        // Between steps (a parcel landing, the tray coming up): give it a moment.
        if (++same > STUCK_AFTER) throw new Error('no step of the hint for too long');
        await sleep(800);
        continue;
      }
      if (hint.step !== last) {
        // The finger shows after a pause (tutorialDelayMs): wait for it, as a new player would.
        for (let i = 0; i < 20 && !hint.fingerShown; i++) {
          await sleep(250);
          hint = await readHint(game);
        }
        const path = `${shotDir}/tutorial-${shots.length + 1}-${hint.step}.png`;
        await game.page.screenshot({ path });
        shots.push({ path, caption: `обучение, шаг ${shots.length + 1}: ${hint.step}` });
        seen.push(hint.step);
        last = hint.step;
        same = 0;
      } else if (++same > STUCK_AFTER) {
        throw new Error(`the step "${hint.step}" does not end`);
      }
      const g = hint.gesture;
      if (!g) continue;
      if (g.kind === 'tap') {
        const p = page(g.at);
        await tap(game, p.x, p.y + 8 * k); // the fingertip is drawn a little above the middle
      } else if (g.kind === 'drag') {
        await drag(game, line(page(g.from), page(g.to), 6), { stepMs: 14, endHoldMs: 150 });
      } else if (g.kind === 'rub') {
        const c = g.at;
        const zigzag = [];
        for (let i = 0; i <= 8; i++) {
          zigzag.push(page({ x: c.x + (i % 2 ? RUB : -RUB), y: c.y - RUB + (i * RUB) / 4 }));
        }
        const points = zigzag.slice(1).flatMap((p, i) => line(zigzag[i], p, 5));
        await drag(game, points, { stepMs: 10, endHoldMs: 60 });
      }
      await sleep(600);
    }
  } catch (error) {
    rows.push(
      row(
        '3.1.3 обучение',
        'первый запуск проходится жестами за пальцем',
        false,
        `${error.message} (шаги: ${seen.join(' → ')})`,
      ),
    );
  }
  await sleep(4000);
  const finished = await game.page.evaluate(
    () => window.__audit.game.scene.getScene('Room').finished === true,
  );
  const path = `${shotDir}/tutorial-${shots.length + 1}-result.png`;
  await game.page.screenshot({ path });
  shots.push({ path, caption: 'обучение пройдено: итог первого заказа' });
  if (!rows.length) {
    rows.push(
      row(
        '3.1.3 обучение',
        'первый запуск проходится жестами за пальцем-подсказкой, без чтения текста',
        finished,
        `${finished ? 'заказ сдан' : 'заказ не сдан'}; шаги: ${seen.join(' → ')}; действий: ${steps}`,
      ),
    );
  }
  rows.push(
    row(
      '1.6 ошибки',
      'обучение: console.error и pageerror',
      game.errors.length === 0,
      game.errors.length ? game.errors.slice(0, 5).join(' | ') : '0',
    ),
  );
  await game.context.close();
  return { rows, shots };
}
