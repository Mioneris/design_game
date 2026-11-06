// Р6c: the analytics of the shipped build on the mock Bridge. The first launch plays its order to the
// result, «Дальше» to the hub, the tap on the next order (interstitial), its room; the mock keeps
// every `analytics.send`. Р7: the first order is first_bathroom, the hub comes as `result_next`.
// Checks: the version on Bridge, the stages of the start, the funnel of one order, the closed list
// of names and flat data, the budget of an order, `performance_sample`, no request off the origin,
// no storage write from analytics.
import { readFileSync } from 'node:fs';
import { sleep } from '../feel-audit/browser.mjs';
import * as S from '../feel-audit/states.mjs';
import { row, tapUntil, waitAdClosed } from './checks.mjs';
import { counters, openRelease } from './harness.mjs';
import { adsAsked, enterRoom, pageRows, playToResult, waitResultButtons } from './scenarios.mjs';

const VERSION = JSON.parse(readFileSync('package.json', 'utf8')).version;
/** src/application/progress-tracker.ts: ANALYTICS_EVENTS, ORDER_EVENT_LIMIT. */
const NAMES = new Set([
  'load_stage',
  'tutorial_step',
  'order_started',
  'room_cleaned',
  'room_closed',
  'order_finished',
  'hub_opened',
  'next_order_tapped',
  'catalog_opened',
  'item_bought',
  'ad_finished',
  'performance_sample',
  'gift_opened',
  'result_next',
]);
const ORDER_EVENT_LIMIT = 15;
const FUNNEL = new Set(['order_started', 'room_cleaned', 'room_closed', 'order_finished']);
const PERFORMANCE_FIELDS = [
  'target_fps',
  'window_ms',
  'active_ms',
  'frame_count',
  'fps_avg',
  'fps_p10',
  'frame_time_p50_ms',
  'frame_time_p95_ms',
  'frame_time_p99_ms',
  'frame_time_max_ms',
  'frames_over_50ms',
  'frames_over_100ms',
  'frames_over_250ms',
  'frames_over_500ms',
  'frames_over_1000ms',
  'game_version',
];
const SNAKE = /^[a-z]+(_[a-z0-9]+)*$/;

const sent = (game) => game.page.evaluate(() => window.__audit.bridge.analytics);
const short = (e) =>
  `${e.name}${e.data?.stage ? `:${e.data.stage}` : ''}${e.data?.step ? `:${e.data.step}` : ''}${e.data?.source ? `:${e.data.source}` : ''}${e.data?.choice ? `:${e.data.choice}` : ''}${e.data?.placement ? `:${e.data.placement}/${e.data.result}` : ''}`;

export async function analyticsRun(browser, url, shotDir) {
  const rows = [];
  const shots = [];
  const game = await openRelease(browser, url);
  let writesPerOrder = null;
  try {
    await S.waitOrder(game);
    await sleep(3000);
    const writesBefore = (await counters(game)).storage.set;
    await playToResult(game);
    await waitResultButtons(game);
    // Р7: the first order's result has one way on, to the hub; the ad comes with the next order.
    await tapUntil(
      () => S.tapLabel(game, /btn-primary/, 0),
      () => game.page.evaluate(() => window.__audit.game.scene.getScene('Hub').sys.isActive()),
      '«Дальше»',
    );
    await S.waitScene(game, 'Hub', { settleMs: 2000 });
    writesPerOrder = (await counters(game)).storage.set - writesBefore;
    const asked = await adsAsked(game, 'interstitial');
    await enterRoom(game);
    if ((await adsAsked(game, 'interstitial')) > asked) {
      await waitAdClosed(game, 'interstitial', 15000);
    }
    // performance_sample: about 30 s of active play after game_ready.
    for (let i = 0; i < 60; i++) {
      if ((await sent(game)).some((e) => e.name === 'performance_sample')) break;
      await sleep(1000);
    }
    const path = `${shotDir}/analytics-second-order.png`;
    await game.page.screenshot({ path });
    shots.push({ path, caption: 'аналитика: второй заказ после хаба' });
  } catch (error) {
    rows.push(row('Р6c сценарий', 'заказ до хаба и следующий заказ', false, error.message));
  }

  // Analytics never write to the storage: 40 events through the game's own tracker, no `set`.
  const quiet = await game.page.evaluate(() => {
    const progress = window.__audit.game.scene.getScene('Room').context.progress;
    const before = window.__audit.bridge.storage.set;
    const count = window.__audit.bridge.analytics.length;
    for (let i = 0; i < 40; i++) progress.adFinished('premium', 'unavailable');
    return {
      writes: window.__audit.bridge.storage.set - before,
      sends: window.__audit.bridge.analytics.length - count,
    };
  });

  const events = await sent(game);
  const { messages } = await counters(game);
  const bridgeInfo = await game.page.evaluate(() => ({
    version: window.__audit.bridge.gameVersion,
    at: window.__audit.bridge.gameVersionAt,
  }));
  const firstSend = events[0]?.at ?? Infinity;
  rows.push(
    row(
      'Р6c версия',
      'bridge.gameVersion из package.json, до первого события',
      bridgeInfo.version === VERSION && bridgeInfo.at <= firstSend,
      `${bridgeInfo.version} (package.json ${VERSION})`,
    ),
  );

  const stages = events.filter((e) => e.name === 'load_stage');
  const readyAt = messages.find((m) => m.message === 'game_ready')?.at;
  const readyStage = stages.find((e) => e.data.stage === 'ready');
  rows.push(
    row(
      'Р6c load_stage',
      'session → atlases → hub_or_flyin_started → ready, по разу, мс растут, ready ≈ game_ready',
      stages.map((e) => e.data.stage).join(',') === 'session,atlases,hub_or_flyin_started,ready' &&
        stages.every((e, i) => i === 0 || e.data.ms >= stages[i - 1].data.ms) &&
        readyStage !== undefined &&
        Math.abs(readyStage.data.ms - readyAt) < 100,
      `${stages.map((e) => `${e.data.stage} ${e.data.ms}`).join(', ')}; game_ready ${Math.round(readyAt ?? -1)}`,
    ),
  );

  // The funnel of the first order and the step to the second.
  const product = events.filter((e) => e.name !== 'performance_sample');
  const flow = product.filter((e) => e.name !== 'load_stage').map(short);
  const funnel = events.filter((e) => FUNNEL.has(e.name));
  const [first, cleaned, closed, finished, second] = funnel;
  const common = (e) => ({
    order_key: e?.data.order_key,
    order_index: e?.data.order_index,
    session_order_index: e?.data.session_order_index,
    is_tutorial: e?.data.is_tutorial,
  });
  const expectedFirst = {
    order_key: 'first_bathroom',
    order_index: 1,
    session_order_index: 1,
    is_tutorial: true,
  };
  const at = (name, from = 0) => product.findIndex((e, i) => i >= from && e.name === name);
  const afterFinish = at('order_finished');
  const funnelOk =
    funnel.map((e) => e.name).join(',') ===
      'order_started,room_cleaned,room_closed,order_finished,order_started' &&
    [first, cleaned, closed, finished].every(
      (e) => JSON.stringify(common(e)) === JSON.stringify(expectedFirst),
    ) &&
    first.data.resumed === false &&
    first.data.rooms === 1 &&
    cleaned.data.room === 'bathroom' &&
    cleaned.data.tasks > 0 &&
    cleaned.data.auto === false &&
    typeof cleaned.data.duration_sec === 'number' &&
    closed.data.zones > 0 &&
    finished.data.stars >= 1 &&
    finished.data.streak === 1 &&
    first.data.style_mixed === false &&
    finished.data.duration_sec >= cleaned.data.duration_sec &&
    at('result_next', afterFinish) > afterFinish &&
    product[at('result_next', afterFinish)].data.choice === 'hub' &&
    at('hub_opened', afterFinish) > at('result_next', afterFinish) &&
    product[at('hub_opened', afterFinish)].data.source === 'result' &&
    at('next_order_tapped', afterFinish) > at('hub_opened', afterFinish) &&
    product[at('next_order_tapped', afterFinish)].data.order_index === 2 &&
    at('ad_finished', afterFinish) > at('next_order_tapped', afterFinish) &&
    product[at('ad_finished', afterFinish)].data.placement === 'interstitial' &&
    at('order_started', afterFinish) > at('ad_finished', afterFinish) &&
    JSON.stringify(common(second)) ===
      JSON.stringify({
        order_key: 'slice_2',
        order_index: 2,
        session_order_index: 2,
        is_tutorial: false,
      });
  rows.push(
    row(
      'Р6c заказ',
      'один заказ: order_started → room_cleaned → room_closed → order_finished → result_next:hub → hub_opened:result → next_order_tapped → ad_finished:interstitial → order_started (2-й)',
      funnelOk,
      flow.slice(0, 16).join(' → '),
    ),
  );
  const steps = events.filter((e) => e.name === 'tutorial_step').map((e) => e.data.step);
  rows.push(
    row(
      'Р6c обучение',
      'tutorial_step: каждый шаг не больше раза, только в первом заказе; Р7: есть break',
      steps.length > 0 && new Set(steps).size === steps.length && steps.includes('break'),
      steps.join(', ') || 'нет',
    ),
  );

  // Names and data: closed list, snake_case, flat values, no text the player typed.
  const bad = events.filter(
    (e) =>
      !NAMES.has(e.name) ||
      !SNAKE.test(e.name) ||
      e.data === null ||
      Object.entries(e.data).some(
        ([key, value]) =>
          !SNAKE.test(key) ||
          !['string', 'number', 'boolean'].includes(typeof value) ||
          /seed|player|user|session_id|url|stack/.test(key),
      ),
  );
  rows.push(
    row(
      'Р6c имена',
      'имена из закрытого списка, snake_case, плоские данные, без seed и id игрока',
      bad.length === 0,
      bad.length
        ? bad
            .slice(0, 3)
            .map((e) => JSON.stringify(e))
            .join(' | ')
        : `${events.length} событий`,
    ),
  );

  // The budget: per order (its order_started to the next), ads and performance aside.
  const spans = [[]];
  for (const e of events) {
    if (e.name === 'order_started') spans.push([]);
    if (e.name !== 'ad_finished' && e.name !== 'performance_sample') spans.at(-1).push(e.name);
  }
  const widest = Math.max(...spans.map((s) => s.length));
  rows.push(
    row(
      'Р6c бюджет',
      `не больше ${ORDER_EVENT_LIMIT} событий на заказ без ad_finished и performance_sample`,
      widest <= ORDER_EVENT_LIMIT,
      `по отрезкам: ${spans.map((s) => s.length).join(', ')}`,
    ),
  );

  const samples = events.filter((e) => e.name === 'performance_sample');
  const sample = samples[0]?.data;
  const sampleOk =
    sample !== undefined &&
    PERFORMANCE_FIELDS.every((f) => f in sample) &&
    sample.game_version === VERSION &&
    sample.frame_count > 0 &&
    sample.active_ms >= 29_000 &&
    sample.window_ms >= sample.active_ms;
  rows.push(
    row(
      'Р6c performance_sample',
      'контракт 1.1.2: все поля, game_version, окно ≈ 30 с активной игры, не на кадр',
      sampleOk && samples.length <= 3,
      sample
        ? `${samples.length} шт.; ${PERFORMANCE_FIELDS.filter((f) => f !== 'game_version')
            .map((f) => `${f} ${sample[f]}`)
            .join(
              ', ',
            )}; ошибки ${sample.js_error_count}/${sample.unhandled_rejection_count}/${sample.webgl_context_loss_count}`
        : 'не пришёл',
    ),
  );

  rows.push(
    row(
      'Р6c хранилище',
      'аналитика не пишет в хранилище: 40 событий — 0 storage.set; записей за первый заказ',
      quiet.writes === 0 && quiet.sends === 40,
      `40 событий → storage.set +${quiet.writes}; за заказ до хаба storage.set ${writesPerOrder ?? '—'}`,
    ),
  );
  rows.push(...(await pageRows(game, 'аналитика')));
  await game.context.close();
  return { rows, shots, writesPerOrder };
}
