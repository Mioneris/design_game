#!/usr/bin/env node
// Bubble wrap v3 (12.15b): headless Chromium 360 × 640, real pointer input. Taps a bubble wrap open and
// records: 6 taps pop 6 bubbles, the target ≥ 44 × 44, the flash growing and fading, the scraps' reach, that the
// popped marks stay on the film and no piece is left on the screen (the ±15 % of the durations is the probe of
// feel-audit); screenshots of
// the wrap before the first tap, after 3 taps, and 130 / 400 ms after the 6th, for the catalog sheet and
// for the lamp and plant zones of the room. `node tools/feel-audit/bubble-shots.mjs [outDir]`.
// A dev server is started unless FEEL_AUDIT_URL points to one.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { launch, openGame, sleep, tap } from './browser.mjs';
import * as P from './parcel-audit.mjs';
import * as S from './states.mjs';

const feel = JSON.parse(readFileSync('src/content/feel.json', 'utf8'));

const OUT = process.argv[2] ?? 'reports/F12-bubble';
const parcels = JSON.parse(readFileSync('src/content/parcels.json', 'utf8'));
mkdirSync(OUT, { recursive: true });

const viewBox = (id) =>
  readFileSync(`art/src/packaging/${id}.svg`, 'utf8')
    .match(/viewBox="([^"]+)"/)[1]
    .split(/\s+/)
    .map(Number);

async function startServer() {
  if (process.env.FEEL_AUDIT_URL) return { url: process.env.FEEL_AUDIT_URL, stop() {} };
  const child = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--port', '5184', '--strictPort', '--host', '127.0.0.1'],
    { stdio: 'ignore' },
  );
  const url = 'http://127.0.0.1:5184/';
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(url)).ok) return { url, stop: () => child.kill() };
    } catch {
      /* not yet */
    }
    await sleep(500);
  }
  child.kill();
  throw new Error('the dev server did not come up');
}

// --- page side ---

/** Page side: lists every picture of the bubble art left on the scene. */
function bubblePieces() {
  const scene = window.roomFlip.game.scene.getScene('Room');
  const found = [];
  const walk = (list) => {
    for (const o of list) {
      if (/bubble-/.test(o.frame?.name ?? '') && o.visible && o.alpha > 0) found.push(o.frame.name);
      if (o.list) walk(o.list);
    }
  };
  walk(scene.children.list);
  return found;
}

/** Page side: remembers the tweens of the wrap's flashes and of its tear (their configs, read at the moment they start). */
function spyTweens() {
  const scene = window.roomFlip.game.scene.getScene('Room');
  const proto = Object.getPrototypeOf(scene.tweens);
  window.__spy = { flashes: [], counters: [] };
  if (proto.__spied) return;
  proto.__spied = true;
  const add = proto.add;
  proto.add = function (config) {
    const target = Array.isArray(config.targets) ? config.targets[0] : config.targets;
    if (target?.frame?.name?.includes('bubble-flash')) {
      window.__spy.flashes.push({
        from: target.scaleX,
        to: config.scaleX,
        alpha: config.alpha,
        duration: config.duration,
      });
    }
    return add.call(this, config);
  };
  const addCounter = proto.addCounter;
  proto.addCounter = function (config) {
    window.__spy.counters.push({ duration: config.duration });
    return addCounter.call(this, config);
  };
}

/**
 * Page side: from the tap, records every frame of the wrap's flashes, scraps and marks on the clock of the
 * game (the real one, minus the time the game stood still). At each time of `stops` (ms after the tap) the
 * game is put to sleep for a screenshot: `window.__hold` says it is waiting, `release` lets it go on.
 */
function record(stops) {
  const game = window.roomFlip.game;
  const rec = {
    t0: performance.now(),
    paused: 0,
    from: 0,
    rows: [],
    pending: [...stops],
    on: true,
  };
  window.__rec = rec;
  window.__hold = null;
  const loop = () => {
    if (!rec.on) return;
    const scene = game.scene.getScene('Room');
    const parcel = scene.catalogSheet?.parcel ?? [...scene.parcels][0] ?? null;
    // The clock starts with the sixth mark: the last tap.
    if (rec.t0 === null && parcel && parcel.bubbleMarks.length >= 6) rec.t0 = performance.now();
    const t = rec.t0 === null ? -1 : performance.now() - rec.t0 - rec.paused;
    rec.rows.push(
      parcel
        ? {
            t,
            flashes: [...parcel.flashes].map((f) => ({ a: f.alpha, s: f.scaleX })),
            scraps: [...parcel.parts.entries()].map(([id, p]) => ({
              id,
              v: p.visible,
              x: p.x,
              y: p.y,
              a: p.alpha,
            })),
            marks: parcel.bubbleMarks.filter((m) => m.visible).length,
            phase: parcel.phase,
          }
        : { t, gone: true },
    );
    if (rec.pending.length && t >= rec.pending[0] && rec.t0 !== null) {
      window.__hold = rec.pending.shift();
      rec.from = performance.now();
      game.loop.sleep();
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function release() {
  const rec = window.__rec;
  rec.paused += performance.now() - rec.from;
  window.__hold = null;
  window.roomFlip.game.loop.wake();
}

function stopRecording() {
  window.__rec.on = false;
  return window.__rec.rows;
}

// --- driver ---

const shot = (game, name) => game.page.screenshot({ path: `${OUT}/${name}.png` });

async function tapN(game, n) {
  for (let i = 0; i < n; i++) {
    const area = await P.parcelArea(game);
    if (!area) throw new Error('no tap area');
    await tap(game, area.x + area.w / 2, area.y + area.h / 2);
    await sleep(220);
  }
}

/** One wrap: before, 3 taps, 6 taps (130 / 400 ms after the last). Returns the numbers of the run. */
async function run(game, name, problems) {
  const area = await P.parcelArea(game);
  await shot(game, `${name}-0-before`);
  if (!area || area.w < 44 || area.h < 44)
    problems.push(
      `${name}: область нажатия ${area ? `${area.w.toFixed(0)}×${area.h.toFixed(0)}` : 'нет'} < 44`,
    );
  await tapN(game, 3);
  await shot(game, `${name}-1-three-taps`);
  await tapN(game, 2);
  const marksBefore = await game.page.evaluate(() => window.currentParcelMarks());
  const tapArea = await P.parcelArea(game);
  await game.page.evaluate(spyTweens);
  await game.page.evaluate(record, [130, 400]);
  await tap(game, tapArea.x + tapArea.w / 2, tapArea.y + tapArea.h / 2);
  for (const ms of [130, 400]) {
    await game.page.waitForFunction(() => window.__hold !== null, null, {
      timeout: 8000,
      polling: 20,
    });
    await shot(game, `${name}-${ms === 130 ? '2-sixth-130ms' : '3-sixth-400ms'}`);
    await game.page.evaluate(release);
  }
  await sleep(1200);
  const rows = await game.page.evaluate(stopRecording);
  const spy = await game.page.evaluate(() => window.__spy);
  const left = await game.page.evaluate(bubblePieces);
  await shot(game, `${name}-4-after`);
  return { rows, left, marksBefore, spy };
}

const out = { runs: [], problems: [] };
const server = await startServer();
const browser = await launch();
try {
  const game = await openGame(browser, server.url);
  await S.waitOrder(game);
  await sleep(2000);
  await S.playOrders(game, 1);
  await S.reload(game);
  await S.enterRoomFromHub(game);
  await sleep(2500);
  await game.page.evaluate(() => {
    window.currentParcelMarks = () => {
      const scene = window.roomFlip.game.scene.getScene('Room');
      const p = scene.catalogSheet?.parcel ?? [...scene.parcels][0];
      return p ? p.bubbleMarks.length : 0;
    };
  });

  // Catalog sheet: the wrap falls in the middle of the sheet at the sheet's own scale.
  await game.page.evaluate(async () => {
    const scene = window.roomFlip.game.scene.getScene('Room');
    scene.openCatalog();
    await scene.catalogSheet.deps.parcels.ensure();
    scene.catalogSheet.unpack({ kind: 'bubble', band: null }, { x: 40, y: 40 });
  });
  await sleep(1500);
  out.runs.push({ name: 'catalog', ...(await run(game, 'catalog', out.problems)) });
  await sleep(1200);
  await game.page.evaluate(() =>
    window.roomFlip.game.scene.getScene('Room').catalogSheet?.destroy(),
  );

  // The room: the lamp and the plant, at `parcelScale`.
  for (const zone of ['light', 'plants']) {
    const scale = await game.page.evaluate((id) => {
      const scene = window.roomFlip.game.scene.getScene('Room');
      if (!scene.context.session.roomView(scene.slot).zones.some((z) => z.zoneId === id))
        return null;
      scene.selectZone(id);
      scene.deliver(id, 'bubble', true);
      const parcel = [...scene.parcels][0];
      // The harness shows the plain film, not the gold of a gift.
      parcel.spec = { ...parcel.spec, gold: undefined };
      [parcel.main, ...parcel.parts.values()].forEach((i) => i.clearTint());
      return parcel.spec.scale;
    }, zone);
    if (scale === null) {
      out.runs.push({ name: zone, skipped: 'в комнате нет такой зоны' });
      continue;
    }
    await sleep(1700);
    out.runs.push({ name: zone, scale, ...(await run(game, zone, out.problems)) });
    await sleep(800);
  }
  await game.context.close();
} finally {
  await browser.close();
  server.stop();
}

// --- numbers ---
// Durations by the clock of a software-rendered page are only a guide (SwiftShader frames are long): the
// ±15 % check of the tweens' durations is the probe of `npm run feel-audit` (keys parcelPopMs, parcelBubbleOpenMs).
// Here: that the flash grows 0.5 → 1.4 and fades, that the scraps end at their offsets, that nothing is left.

const FLY = {
  'bubble-scrap-a': [-44, -52],
  'bubble-scrap-b': [50, -36],
  'bubble-scrap-c': [-22, 34],
};
const rows = [];
for (const r of out.runs) {
  if (r.skipped) {
    rows.push(`| ${r.name} | ${r.skipped} |`);
    continue;
  }
  const frames = r.rows.filter((f) => !f.gone);
  const flash = r.spy.flashes.at(-1);
  const grown = flash ? flash.to / flash.from / 2.8 : null;
  const popOk = flash && Math.abs(flash.duration - feel.parcelPopMs) <= feel.parcelPopMs * 0.15;
  const tear = r.spy.counters.at(-1);
  const tearOk =
    tear && Math.abs(tear.duration - feel.parcelBubbleOpenMs) <= feel.parcelBubbleOpenMs * 0.15;
  const tearFrames = frames.filter((f) => f.scraps.some((s) => s.v));
  const tearStart = tearFrames[0];
  const gone = r.rows.find((f) => f.gone);
  const reach = {};
  for (const f of tearFrames) for (const s of f.scraps) if (s.v && s.a > 0) reach[s.id] = s;
  const far = Object.entries(FLY).map(([id, [x, y]]) => {
    const s = reach[id];
    return s ? Math.hypot(s.x, s.y) / Math.hypot(x, y) : 0;
  });
  const firstAlpha = tearStart?.scraps[0]?.a;
  if (r.marksBefore !== 5)
    out.problems.push(`${r.name}: перед 6-м тапом ${r.marksBefore} меток (нужно 5)`);
  if (r.left.length) out.problems.push(`${r.name}: на экране остались: ${r.left.join(', ')}`);
  if (!gone) out.problems.push(`${r.name}: посылка не исчезла после разлёта`);
  if (!flash || Math.abs(grown - 1) > 0.02 || flash.alpha !== 0)
    out.problems.push(`${r.name}: вспышка не 0,5 → 1,4 с затуханием (${JSON.stringify(flash)})`);
  if (!popOk)
    out.problems.push(`${r.name}: вспышка ${flash?.duration} мс (цель ${feel.parcelPopMs} ±15 %)`);
  if (!tearOk)
    out.problems.push(
      `${r.name}: разлёт ${tear?.duration} мс (цель ${feel.parcelBubbleOpenMs} ±15 %)`,
    );
  if (!tearStart || firstAlpha !== 1)
    out.problems.push(`${r.name}: обрывки начинаются не с alpha 1`);
  if (far.some((v) => v < 0.5))
    out.problems.push(
      `${r.name}: обрывки не долетают (${far.map((v) => v.toFixed(2)).join(', ')})`,
    );
  rows.push(
    `| ${r.name} | ${r.scale ?? '1,7 (лист каталога)'} | ${flash?.duration} мс, масштаб 0,5 → 1,4 (×${(flash.to / flash.from).toFixed(1)}), alpha → ${flash?.alpha} | ${tear?.duration} мс | ${far.map((v) => v.toFixed(2)).join(' / ')} | ${gone ? 'да' : 'нет'} | ${r.left.length} |`,
  );
}

// The popped marks lie on the film: the 36 × 36 mark at each spot stays inside the 115 × 114 film.
const film = viewBox('bubble-closed');
const mark = viewBox('bubble-popped');
for (const [x, y] of parcels.bubbles) {
  const inside =
    x + mark[0] >= film[0] &&
    x + mark[0] + mark[2] <= film[0] + film[2] &&
    y + mark[1] >= film[1] &&
    y + mark[1] + mark[3] <= film[1] + film[3];
  if (!inside) out.problems.push(`метка в (${x}, ${y}) выходит за плёнку`);
}

const report = [
  '| Запуск | parcelScale | вспышка | разлёт | обрывки: доля пути a / b / c до последнего кадра с видимым alpha | посылка убрана | картинок bubble-* на экране |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  ...rows,
  '',
  'Длительности и масштабы — из конфигов твинов, снятых на старте (частота кадров SwiftShader для сэмплов мала); проба `npm run feel-audit` меряет их ещё и по кадрам.',
  `Проблемы: ${out.problems.length ? out.problems.join('; ') : 'нет'}`,
].join('\n');
writeFileSync(`${OUT}/frames.md`, report + '\n');
writeFileSync(`${OUT}/frames.json`, JSON.stringify(out.runs, null, 1));
console.log(report);
process.exit(out.problems.length ? 1 : 0);
