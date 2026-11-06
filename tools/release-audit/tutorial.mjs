// 3.5 / rule 3.1.3: the first launch is played by doing what the finger of the hint shows, never by
// reading its caption. The script asks the hint where its finger works (the gesture it animates),
// repeats that gesture with a real touch, and takes a picture of every new step. Р7: the first order
// is the bathroom with tile; the finger shows each new action once (drag, erase, break, pick), and
// the same action again is done without it, as a player who has just learned it would.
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
/** «Готово» (layout.ts SCREEN.done): the finger no longer points at it (Р7), the player knows it. */
const DONE = { x: 269, y: 592 };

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
      canFinish: hint?.target?.view?.canFinish ?? false,
      finished: room.finished === true,
      /** Tasks done and zones chosen: the run is stuck only while this stands still. */
      progress: (() => {
        const view = room.context.session.activeOrder
          ? room.context.session.roomView(room.slot)
          : null;
        const broken = [...(room.dirt?.zones?.values?.() ?? [])]
          .flat()
          .reduce((sum, z) => sum + z.share, 0);
        return view ? `${view.tasksDone}|${view.chosen}|${broken.toFixed(2)}` : '-';
      })(),
      /** No finger: the gesture of an action already learned, on what is left of the room. */
      own: (() => {
        const view = hint?.target?.view;
        if (!hint || hint.step || !view || view.isCleaned) return null;
        const open = view.tasks.filter((t) => !t.done);
        const kinds = new Set(open.map((t) => t.kind));
        const want =
          kinds.has('trash') || kinds.has('furniture')
            ? 'drag'
            : kinds.has('stain')
              ? 'erase'
              : view.tiled || kinds.has('floor')
                ? 'break'
                : 'pull';
        if (want === 'break') {
          // Tile and floor: one stroke zigzags over every strip that is left (breaking works anywhere).
          const ids = new Set(
            open.filter((t) => t.kind === 'wallpaper' || t.kind === 'floor').map((t) => t.id),
          );
          const strips = room.world
            .dirt()
            .filter((h) => h.peel && h.strip && ids.has(h.taskId))
            .map((h) => h.peel);
          if (strips.length === 0) return null;
          const points = [];
          for (const strip of strips) {
            const xs = strip.hit.map((p) => p[0]);
            const ys = strip.hit.map((p) => p[1]);
            const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
            const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
            for (let i = 0; i <= 8; i++) {
              const x = x0 + ((x1 - x0) * i) / 8;
              const y = i % 2 ? y1 : y0;
              points.push(hint.toScreen({ x: strip.anchorAt.x + x, y: strip.anchorAt.y + y }));
            }
          }
          return { step: want, gesture: { kind: 'sweep', points } };
        }
        const saved = hint.step;
        hint.step = want;
        try {
          return { step: want, gesture: hint.resolve() };
        } finally {
          hint.step = saved;
        }
      })(),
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
  let progress = null;
  let steps = 0;
  try {
    for (steps = 0; steps < 120; steps++) {
      await sleep(400);
      let hint = await readHint(game);
      if (hint.finished || hint.scene !== 'Room') break;
      if (process.env.AUDIT_DEBUG) {
        console.error(
          JSON.stringify({
            step: hint.step,
            own: hint.own?.step,
            g: (hint.own?.gesture ?? hint.gesture)?.kind,
            progress: hint.progress,
            same,
          }),
        );
      }
      if (hint.progress !== progress) {
        progress = hint.progress;
        same = 0;
      }
      if (!hint.step && hint.canFinish) {
        // Every zone has its look: «Готово», which the player has seen lit since the last pick.
        const at = page({ x: DONE.x, y: DONE.y });
        await tap(game, at.x, at.y);
        if (seen.at(-1) !== 'done (сам)') seen.push('done (сам)');
        await sleep(1500);
        continue;
      }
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
      if (!hint.step && hint.own?.gesture) {
        // The action was shown once already: the player does it again without the finger.
        if (seen.at(-1) !== `${hint.own.step} (сам)`) seen.push(`${hint.own.step} (сам)`);
        hint = { ...hint, gesture: hint.own.gesture };
      } else if (!hint.step) {
        // Between steps (a parcel landing, the tray coming up): give it a moment.
        if (++same > STUCK_AFTER) throw new Error('no step of the hint for too long');
        await sleep(800);
        continue;
      }
      if (hint.step && hint.step !== last) {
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
      } else if (++same > STUCK_AFTER * 2) {
        throw new Error(`the step "${hint.step ?? hint.own?.step}" does not end`);
      }
      const g = hint.gesture;
      if (!g) continue;
      if (g.kind === 'tap') {
        const p = page(g.at);
        await tap(game, p.x, p.y + 8 * k); // the fingertip is drawn a little above the middle
      } else if (g.kind === 'drag') {
        await drag(game, line(page(g.from), page(g.to), 6), { stepMs: 14, endHoldMs: 150 });
      } else if (g.kind === 'sweep') {
        const at = g.points.map(page);
        await drag(
          game,
          at.slice(1).flatMap((p, i) => line(at[i], p, 6)),
          {
            stepMs: 12,
            endHoldMs: 60,
          },
        );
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
  // Р7: the first order is the bathroom of first_bathroom, and each new action had its finger.
  const order = await game.page.evaluate(() => {
    const s = window.roomFlip.session;
    return { completed: s.ordersCompleted, first: s.street.isSlotDone('house_01/bathroom') };
  });
  const shown = ['drag', 'erase', 'break', 'pick'].filter((step) => seen.includes(step));
  rows.push(
    row(
      'Р7 первый заказ',
      'ванная с кафелем; палец показал перетаскивание, стирание, удар по кафелю и выбор по разу',
      order.first && shown.length === 4,
      `ванная ${order.first ? 'сдана' : 'не сдана'}; показаны: ${shown.join(', ') || 'ничего'}`,
    ),
  );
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
