#!/usr/bin/env node
// Release audit (R5, Р3): the shipped build (dist/ of `npm run build`) in headless Chromium on a mock
// Bridge, against the platform rules of docs/PLAYABLES.md. Phones 360×640 and 412×915, desktops
// 1280×720, 1920×1080, 2560×1080, a square 1000×1000, a tablet 1024×768 and 768×1024, a turn
// 412×915 ↔ 915×412. Report and screenshots in .cache/release-audit/.
// `npm run release-audit` builds first; `--orders N` sets the long session (default 20), `--only a,b`
// runs some scenarios (phone, muted, ads, adorder, desktop, turn, tutorial, analytics, long).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DIST_DIR, fail } from './lib.mjs';
import { row } from './release-audit/checks.mjs';
import { launch, startPreview } from './release-audit/harness.mjs';
import {
  adsOverGame,
  desktop,
  lateReward,
  longSession,
  mutedStart,
  phoneLifecycle,
  turnMidOrder,
} from './release-audit/scenarios.mjs';
import { tutorial } from './release-audit/tutorial.mjs';
import { analyticsRun } from './release-audit/analytics.mjs';
import { hubLandscape } from './release-audit/hub-landscape.mjs';
import { roomLandscape } from './release-audit/room-landscape.mjs';

const OUT_DIR = '.cache/release-audit';
const SHOT_DIR = `${OUT_DIR}/shots`;
const PORT = 5193;
/**
 * Р8a: desktops, squares, a tablet both ways (the mode is by the window's shape); Р8d: the windows of
 * the release 0.3.0 all in one list — two phones, a small square, the tablet, three landscapes.
 */
const DESKTOPS = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1080 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 1000, height: 1000 },
  { width: 640, height: 640 },
  { width: 360, height: 640 },
  { width: 412, height: 915 },
];

/** Р8b: the hub on the windows of the phase (three landscape shapes, the iPad, two phones). */
const HUB_WINDOWS = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1080 },
  { width: 1024, height: 768 },
  { width: 360, height: 640 },
  { width: 412, height: 915 },
];

/** Р8c: the room and the result on three landscape shapes, the iPad on its side, a phone. */
const ROOM_WINDOWS = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1080 },
  { width: 1024, height: 768 },
  { width: 360, height: 640 },
];

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const ORDERS = Number(option('orders') ?? 20);
const ONLY = option('only')?.split(',') ?? null;
const runs = (name) => !ONLY || ONLY.includes(name);

// The audit is of the release: a production build with Bridge beside it and no dev panel.
for (const file of ['index.html', 'playgama-bridge.js', 'playgama-bridge-config.json']) {
  if (!existsSync(`${DIST_DIR}/${file}`)) fail(`${DIST_DIR}/${file} missing: run npm run build`);
}
if (existsSync(`${DIST_DIR}/gallery`)) fail(`${DIST_DIR} is a preview build: run npm run build`);

/** What the build says about itself, without a browser: the Bridge config (S1, 1.4.1.3). */
function configRows() {
  const config = JSON.parse(readFileSync(`${DIST_DIR}/playgama-bridge-config.json`, 'utf8'));
  const device = config.device ?? {};
  const portrait =
    device.useBuiltInOrientationPopup === true &&
    JSON.stringify(device.supportedOrientations) === '["portrait"]';
  return [
    row(
      '1.4.1.3 заглушка «поверните»',
      'playgama-bridge-config.json: device.useBuiltInOrientationPopup и supportedOrientations ["portrait"] (заглушку рисует Bridge, мок её не показывает)',
      portrait,
      JSON.stringify(device),
    ),
  ];
}

rmSync(OUT_DIR, { recursive: true, force: true });
mkdirSync(SHOT_DIR, { recursive: true });
const server = await startPreview(PORT);
const browser = await launch();
const rows = [...configRows()];
const shots = [];
let timeline = [];
const scenarios = [
  [
    'phone',
    'телефон 360×640: старт, пауза, сворачивание, поворот, перезагрузка',
    () => phoneLifecycle(browser, server.url, SHOT_DIR),
  ],
  [
    'muted',
    'телефон 412×915: старт без звука, язык, настройки комнаты, поворот',
    () => mutedStart(browser, server.url, SHOT_DIR),
  ],
  [
    'ads',
    'реклама поверх игры: rewarded ×2 и interstitial',
    () => adsOverGame(browser, server.url, SHOT_DIR),
  ],
  [
    'adorder',
    'rewarded: closed раньше rewarded, пауза платформы снимается поздно',
    () => lateReward(browser, server.url, SHOT_DIR),
  ],
  [
    'desktop',
    'окна: десктопы, квадрат, планшет в обе стороны (Р8a)',
    () => desktop(browser, server.url, SHOT_DIR, DESKTOPS),
  ],
  [
    'turn',
    'поворот 412×915 ↔ 915×412 посреди уборки (Р8a)',
    () => turnMidOrder(browser, server.url, SHOT_DIR),
  ],
  [
    'hub',
    'хаб в ландшафте и портрете: окна, цели, мышь, настройки, каталог, смена режима, пролёты, заказы (Р8b)',
    () => hubLandscape(browser, server.url, SHOT_DIR, HUB_WINDOWS),
  ],
  [
    'room',
    'комната и итог в ландшафте и портрете: окна, цели, мышь, колесо, смена режима, две комнаты (Р8c)',
    () => roomLandscape(browser, server.url, SHOT_DIR, ROOM_WINDOWS),
  ],
  ['tutorial', 'обучение жестами', () => tutorial(browser, server.url, SHOT_DIR)],
  [
    'analytics',
    'аналитика Playgama: события заказа, performance_sample (Р6c)',
    () => analyticsRun(browser, server.url, SHOT_DIR),
  ],
  [
    'long',
    `длинная сессия, ${ORDERS} заказов`,
    () => longSession(browser, server.url, ORDERS, SHOT_DIR),
  ],
];
try {
  for (const [name, title, run] of scenarios) {
    if (!runs(name)) continue;
    console.error(`${name}: ${title}…`);
    try {
      const result = await run();
      rows.push(...result.rows);
      shots.push(...result.shots);
      if (result.timeline) timeline = result.timeline;
    } catch (error) {
      rows.push(row('сценарий', title, false, `упал: ${String(error.message).split('\n')[0]}`));
    }
  }
} finally {
  await browser.close();
  server.stop();
}

const failed = rows.filter((r) => !r.ok);
const lines = [
  '# release-audit',
  '',
  `Сборка: \`${DIST_DIR}/\` (production, Bridge подменён моком \`tools/release-audit/mock-bridge.js\`). ${new Date().toISOString()}`,
  '',
  '| Пункт | Проверка | Результат | Итог |',
  '| --- | --- | --- | --- |',
  ...rows.map(
    (r) =>
      `| ${r.item} | ${r.check} | ${String(r.result).replace(/\|/g, '/')} | ${r.ok ? 'ок' : '**нет**'} |`,
  ),
  '',
  '## Скриншоты',
  '',
  ...shots.map((s) => `- \`${s.path}\` — ${s.caption}`),
];
if (timeline.length) lines.push('', '## Длинная сессия', '', ...timeline.map((t) => `- ${t}`));
writeFileSync(`${OUT_DIR}/report.md`, `${lines.join('\n')}\n`);
console.log(
  `${rows.length - failed.length}/${rows.length} проверок ок; отчёт ${OUT_DIR}/report.md`,
);
if (failed.length) {
  console.error(
    `release-audit FAILED:\n${failed.map((r) => `  - ${r.item}: ${r.check} → ${r.result}`).join('\n')}`,
  );
  process.exit(1);
}
