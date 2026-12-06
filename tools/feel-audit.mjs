#!/usr/bin/env node
// Feel audit (rule 13 of CLAUDE.md, docs/FEEL.md "Автоматическая проверка"): headless Chromium at 360 × 640 with real
// pointer events (mouse and CDP touch); Р8c: the screens and the kitchen again in the landscape window 800 × 450. Checks the touch targets, the gestures, the durations of the animations
// by frames and the time input is blocked. `npm run feel-audit`; `--table` prints only feel.json against FEEL.md.
// A dev server is started unless FEEL_AUDIT_URL points to one. Playwright: the package, or PLAYWRIGHT_NODE_PATH.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { LANDSCAPE, launch, PORTRAIT, useViewport } from './feel-audit/browser.mjs';
import { readFeel, rangeTable } from './feel-audit/report.mjs';
import { auditScreens } from './feel-audit/scenarios-ui.mjs';
import { playKitchen } from './feel-audit/scenarios-play.mjs';
import { summarize } from './feel-audit/probe.mjs';
import { auditAutoClean } from './feel-audit/auto-clean-audit.mjs';

const MAX_BLOCK_MS = 1200;
/** Blocking that is not an animation of the game: the ad's own time, and the way out of the scene. */
const ALLOWED_BLOCKS =
  /идёт реклама|уход из комнаты|пролёт первого запуска|пролёт к следующему заказу/;
const TIMING_TOLERANCE = 0.15;
/**
 * Known, decided-by-layout cases: reported, not failed. The catalog in the landscape window is still
 * the portrait sheet at ×0.70 (Р8b); its own landscape layout is Р8d.
 */
const EXCEPTIONS = [
  {
    match: /^\[цели\] каталог \(шторка\) \(ландшафт /,
    reason: 'каталог в ландшафте — портретная шторка ×0.70 до Р8d (Р8b)',
  },
];

const feel = readFeel();
const table = rangeTable(feel);
if (process.argv.includes('--table')) {
  console.log(table.markdown);
  console.log(`\nВне диапазона: ${table.outside.length ? table.outside.join('; ') : 'нет'}`);
  process.exit(table.outside.length ? 1 : 0);
}

async function startServer() {
  if (process.env.FEEL_AUDIT_URL) return { url: process.env.FEEL_AUDIT_URL, stop() {} };
  const port = 5183;
  const child = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      '--port',
      String(port),
      '--strictPort',
      '--host',
      '127.0.0.1',
    ],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(url)).ok) return { url, stop: () => child.kill() };
    } catch {
      /* not yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  child.kill();
  throw new Error('the dev server did not come up');
}

const server = await startServer();
const browser = await launch();
const problems = [];
const excused = [];
const lines = [];
const say = (text = '') => lines.push(text);
try {
  const takeScreens = (run) => {
    for (const p of run.problems.map((p) => `[цели] ${p}`)) {
      const known = EXCEPTIONS.find((e) => e.match.test(p));
      if (known) excused.push(`${p} — ${known.reason}`);
      else problems.push(p);
    }
    problems.push(...run.errors.map((e) => `[консоль] ${e}`));
  };
  console.error('1/4 экраны (мышь)…');
  const screens = await auditScreens(browser, server.url);
  takeScreens(screens);
  console.error('2/4 кухня (мышь)…');
  const mouse = await playKitchen(browser, server.url, { touch: false, feel, full: true });
  console.error('3/4 кухня (тач)…');
  const touch = await playKitchen(browser, server.url, { touch: true, feel, full: false });
  // Р8c: the room and the result in landscape: the same screens, the kitchen with the mouse and with
  // a finger (a landscape tablet), in the frame at scale 1.
  useViewport(LANDSCAPE);
  console.error('3a/4 экраны в ландшафте 800×450 (мышь)…');
  const screensWide = await auditScreens(browser, server.url);
  takeScreens(screensWide);
  console.error('3b/4 кухня в ландшафте (мышь)…');
  const mouseWide = await playKitchen(browser, server.url, { touch: false, feel, full: false });
  console.error('3c/4 кухня в ландшафте (тач)…');
  const touchWide = await playKitchen(browser, server.url, { touch: true, feel, full: false });
  useViewport(PORTRAIT);
  const runs = [mouse, touch, mouseWide, touchWide];
  for (const run of runs) {
    problems.push(
      ...run.problems.map((p) => `[ввод] ${p}`),
      ...run.errors.map((e) => `[консоль] ${run.input}: ${e}`),
    );
  }

  console.error('4/4 длительности и блокировка ввода…');
  const timing = summarize([
    screens.probe,
    screensWide.probe,
    ...runs.flatMap((run) => run.probes),
  ]);
  const frame = timing.frameMs;
  say('## Длительности по кадрам');
  say(
    `Медиана кадра в этом прогоне: ${frame.toFixed(0)} мс (software-рендер, значения — ориентир, допуск ±${TIMING_TOLERANCE * 100}% или 2,5 кадра).`,
  );
  say('| Ключ | Задано, мс | Измерено (медиана), мс | Δ | Замеров | Вердикт |');
  say('| --- | --- | --- | --- | --- | --- |');
  for (const r of timing.rows.sort((a, b) => a.key.localeCompare(b.key))) {
    const diff = r.median - r.cfg;
    const ok = Math.abs(diff) <= Math.max(TIMING_TOLERANCE * r.cfg, 2.5 * frame);
    say(
      `| \`${r.key}\` | ${r.cfg} | ${r.median.toFixed(0)} | ${(r.delta * 100).toFixed(0)}% | ${r.n} | ${ok ? 'ок' : '**вне допуска**'} |`,
    );
    if (!ok)
      problems.push(`[длительность] ${r.key}: задано ${r.cfg}, измерено ${r.median.toFixed(0)} мс`);
  }
  say();
  say('## Блокировка ввода');
  say(`| Сцена | Что блокирует | Длительность, мс | Вердикт |`);
  say('| --- | --- | --- | --- |');
  const blocks = timing.blocks.filter((b) => b.ms >= 200).sort((a, b) => b.ms - a.ms);
  for (const b of blocks) {
    const allowed = ALLOWED_BLOCKS.test(b.flags);
    const ok = b.ms <= MAX_BLOCK_MS || allowed;
    say(
      `| ${b.scene} | ${b.flags} | ${b.ms.toFixed(0)} | ${ok ? (allowed && b.ms > MAX_BLOCK_MS ? 'вне правила (реклама, выход из сцены, пролёт по ТЗ)' : 'ок') : '**> 1,2 с**'} |`,
    );
    if (!ok) problems.push(`[блокировка] ${b.scene}: ${b.flags} ${b.ms.toFixed(0)} мс`);
  }
  if (!blocks.length) say('| — | дольше 200 мс блокировок не было | — | ок |');

  console.error('5/5 кнопка автоуборки…');
  const autoClean = await auditAutoClean(browser, server.url);
  problems.push(...autoClean.problems);
  say();
  say('## Автоуборка за ролик (Ф12.16)');
  say('| Проверка | Итог |');
  say('| --- | --- |');
  for (const row of autoClean.rows) say(row);

  say();
  say('## Колесо мыши (Р8c)');
  say('| Проверка | Итог | Вердикт |');
  say('| --- | --- | --- |');
  for (const w of [...screens.wheel, ...screensWide.wheel])
    say(`| ${w.what} | ${w.result} | ${w.ok ? 'ок' : '**нет**'} |`);

  say();
  say('## Области нажатия: размеры по экранам');
  say('| Экран | Цель | Размер, px | Замечания |');
  say('| --- | --- | --- | --- |');
  for (const r of [
    ...screens.rows,
    ...screensWide.rows,
    ...runs.flatMap((run) => run.resultTargets ?? []),
  ])
    say(
      `| ${r.state} | ${r.label} | ${r.w.toFixed(0)}×${r.h.toFixed(0)} | ${r.issues.join('; ') || 'ок'} |`,
    );
  say();
  say('## Предметы уборки (область, за которую берут)');
  say('| Ввод | Предмет | Картинка, px | Область нажатия, px | Замечания |');
  say('| --- | --- | --- | --- | --- |');
  for (const run of runs)
    for (const r of run.pieces)
      say(
        `| ${run.input} | ${r.task} | ${r.picture} | ${r.w.toFixed(0)}×${r.h.toFixed(0)} | ${r.issues.join('; ') || 'ок'} |`,
      );
  say();
  say('## Жесты');
  say('| Ввод | Жест | Итог |');
  say('| --- | --- | --- |');
  for (const run of runs) {
    for (const g of run.gestures) say(`| ${g.input} | ${g.what} | ${g.result} |`);
    for (const p of run.parcels)
      say(
        `| ${p.input} | посылка «${p.kind}»${p.zone ? ` (${p.zone})` : ''} | ${p.taps === undefined ? p.result : `${p.taps ?? '> 14'} тап., область ${p.area}, пузырей ${p.bubbles}`} |`,
      );
  }
} catch (error) {
  problems.push(`[сбой прогона] ${error.stack ?? error}`);
} finally {
  await browser.close();
  server.stop();
}

const out = [
  '# Аудит ощущения',
  '',
  '## Таблица feel.json ↔ docs/FEEL.md',
  table.markdown,
  '',
  ...lines,
  '',
  '## Исключения (решает раскладка, не код)',
  excused.length ? excused.map((p) => `- ${p}`).join('\n') : 'нет',
  '',
  '## Нарушения',
  problems.length ? problems.map((p) => `- ${p}`).join('\n') : 'нет',
].join('\n');
mkdirSync('.cache/feel-audit', { recursive: true });
writeFileSync('.cache/feel-audit/report.md', out);
console.log(out);
console.log(`\nОтчёт: .cache/feel-audit/report.md · нарушений: ${problems.length}`);
process.exit(problems.length || table.outside.length ? 1 : 0);
