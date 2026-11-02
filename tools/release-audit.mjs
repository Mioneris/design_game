#!/usr/bin/env node
// Release audit (R5, Р3): the shipped build (dist/ of `npm run build`) in headless Chromium on a mock
// Bridge, against the platform rules of docs/PLAYABLES.md. Phones 360×640 and 412×915, desktops
// 1280×720, 1920×1080, 2560×1080. Report and screenshots in .cache/release-audit/.
// `npm run release-audit` builds first; `--orders N` sets the long session (default 20), `--only a,b`
// runs some scenarios (phone, muted, ads, desktop, tutorial, long).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DIST_DIR, fail } from './lib.mjs';
import { row } from './release-audit/checks.mjs';
import { launch } from './release-audit/harness.mjs';
import {
  adsOverGame,
  desktop,
  longSession,
  mutedStart,
  phoneLifecycle,
} from './release-audit/scenarios.mjs';
import { tutorial } from './release-audit/tutorial.mjs';

const OUT_DIR = '.cache/release-audit';
const SHOT_DIR = `${OUT_DIR}/shots`;
const PORT = 5193;
const DESKTOPS = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1080 },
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

async function startServer() {
  const child = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'preview',
      '--port',
      String(PORT),
      '--strictPort',
      '--host',
      '127.0.0.1',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const url = `http://127.0.0.1:${PORT}/`;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(url)).ok) return { url, stop: () => child.kill() };
    } catch {
      /* not yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  child.kill();
  throw new Error('vite preview did not come up');
}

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
const server = await startServer();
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
  ['desktop', 'десктопы', () => desktop(browser, server.url, SHOT_DIR, DESKTOPS)],
  ['tutorial', 'обучение жестами', () => tutorial(browser, server.url, SHOT_DIR)],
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
