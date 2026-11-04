#!/usr/bin/env node
// Load audit (Р6a): how long the shipped build takes to `firstFrameReady` and `game_ready`, by stage,
// in headless Chromium on the mock Bridge, on an open network and under the DevTools throttling
// profiles 4G and Fast 3G. Each run is a cold first launch (new context, empty cache, empty save).
// The files are served as a CDN would: gzip for text, and `playgama-bridge.js` is the mock with the
// real file appended as a comment, so its download and parse cost what the real one does.
// `npm run load-audit` builds first; `--runs N` (default 3), `--only open,4g,3g`, `--out <file>`.
// Report: .cache/load-audit/report.md (or --out) and report.json.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { DIST_DIR, fail } from './lib.mjs';
import { launch, platformStorage } from './release-audit/harness.mjs';

const OUT_DIR = '.cache/load-audit';
const PORT = 5194;
const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const RUNS = Number(option('runs') ?? 3);
const ONLY = option('only')?.split(',') ?? null;
const OUT = option('out') ?? `${OUT_DIR}/report.md`;

/** Chrome DevTools presets (throughput in bytes/s, latency in ms). */
const PROFILES = [
  { key: 'open', title: 'без троттлинга', conditions: null },
  {
    key: '4g',
    title: '4G (DevTools: 9 Мбит/с × 0,9, 165 мс)',
    conditions: {
      latency: 165,
      downloadThroughput: (9e6 * 0.9) / 8,
      uploadThroughput: (1.5e6 * 0.9) / 8,
    },
  },
  {
    key: '3g',
    title: 'Fast 3G (DevTools: 1,6 Мбит/с × 0,9, 562,5 мс)',
    conditions: {
      latency: 562.5,
      downloadThroughput: (1.6e6 * 0.9) / 8,
      uploadThroughput: (0.75e6 * 0.9) / 8,
    },
  },
].filter((p) => !ONLY || ONLY.includes(p.key));

for (const file of ['index.html', 'playgama-bridge.js']) {
  if (!existsSync(`${DIST_DIR}/${file}`)) fail(`${DIST_DIR}/${file} missing: run npm run build`);
}
if (existsSync(`${DIST_DIR}/gallery`)) fail(`${DIST_DIR} is a preview build: run npm run build`);

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
};
const COMPRESSED = new Set(['.html', '.js', '.mjs', '.json', '.css']);
const MOCK = readFileSync(new URL('./release-audit/mock-bridge.js', import.meta.url), 'utf8');
const PROBES = readFileSync(new URL('./release-audit/page-probes.js', import.meta.url), 'utf8');
const REAL_BRIDGE = readFileSync(`${DIST_DIR}/playgama-bridge.js`, 'utf8');
const BRIDGE_BODY = `${MOCK}\n/* the real Bridge, for its weight:\n${REAL_BRIDGE.replace(/\*\//g, '* /')}\n*/\n`;

const cache = new Map();
function body(path) {
  if (!cache.has(path)) {
    const ext = extname(path);
    let raw = path.endsWith('/playgama-bridge.js') ? Buffer.from(BRIDGE_BODY) : readFileSync(path);
    cache.set(path, { raw, gz: COMPRESSED.has(ext) ? gzipSync(raw) : null, ext });
  }
  return cache.get(path);
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const path = join(DIST_DIR, rel);
  if (!path.startsWith(normalize(DIST_DIR)) || !existsSync(path)) {
    res.writeHead(404).end();
    return;
  }
  const file = body(path);
  const headers = {
    'content-type': TYPES[file.ext] ?? 'application/octet-stream',
    'cache-control': 'no-store',
  };
  if (file.gz && /gzip/.test(req.headers['accept-encoding'] ?? '')) {
    headers['content-encoding'] = 'gzip';
    res.writeHead(200, headers).end(file.gz);
  } else res.writeHead(200, headers).end(file.raw);
});
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
const URL_ROOT = `http://127.0.0.1:${PORT}/`;

/** One cold start; returns the stages in ms from the start of navigation. */
async function measure(browser, conditions) {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  const storage = platformStorage();
  await context.exposeFunction('__auditStorage', (op, keys, list) =>
    storage.handle(op, keys, list),
  );
  await context.addInitScript({ content: PROBES });
  // Frame times: on a machine without a GPU the first frames of a scene are slow, and the scene
  // clock of Phaser then runs slower than the wall clock (its step is capped).
  await context.addInitScript(() => {
    window.__frames = [];
    const tick = (t) => {
      window.__frames.push(t);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  // A page of a real phone has the focus; a headless one does not, and Phaser then caps the step
  // of its clock at 1/60 s: on slow software frames the intro of the first launch would take
  // three times its length. The emulated focus measures the game as the player sees it.
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (conditions) {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...conditions });
  }
  await page.goto(URL_ROOT, { waitUntil: 'commit' });
  await page.waitForFunction(
    () => window.__audit?.bridge?.messages?.some((m) => m.message === 'game_ready'),
    null,
    { timeout: 180000, polling: 100 },
  );
  // A moment more: what loads after game_ready (the sound, Р6a) is counted apart.
  await page.waitForTimeout(conditions ? 8000 : 2000);
  const result = await page.evaluate(() => {
    const marks = Object.fromEntries(
      performance
        .getEntriesByType('mark')
        .filter((m) => m.name.startsWith('rf:'))
        .map((m) => [m.name.slice(3), m.startTime]),
    );
    const ready = window.__audit.bridge.messages.find((m) => m.message === 'game_ready');
    const resources = performance.getEntriesByType('resource').map((r) => ({
      name: r.name,
      start: r.startTime,
      end: r.responseEnd,
      size: r.transferSize || r.encodedBodySize,
    }));
    const nav = performance.getEntriesByType('navigation')[0];
    const between = (from, to) => {
      const list = window.__frames.filter((t) => t >= from && t <= to);
      const gaps = list.slice(1).map((t, i) => t - list[i]);
      return { frames: list.length, maxGap: gaps.length ? Math.max(...gaps) : null };
    };
    return {
      introFrames:
        marks.hub !== undefined && marks['hub-zoom'] !== undefined
          ? between(marks.hub, marks['hub-zoom'])
          : null,
      marks,
      gameReady: ready.at,
      firstDraw: window.__audit.firstDrawAt,
      html: nav?.responseEnd ?? null,
      resources,
    };
  });
  await context.close();
  return result;
}

/** What kind of file a resource is, for the table. */
function kindOf(name) {
  const path = new URL(name).pathname;
  if (path.endsWith('playgama-bridge.js')) return 'bridge';
  if (path.includes('/audio/')) return 'sound';
  if (path.endsWith('.woff2')) return 'font';
  if (path.endsWith('manifest.json')) return 'manifest';
  if (path.includes('/art/')) return 'atlas';
  if (/\.(m?js|css)$/.test(path)) return 'code';
  return 'other';
}

function stagesOf(run) {
  const m = run.marks;
  const byKind = {};
  for (const r of run.resources) {
    const kind = kindOf(r.name);
    const k = (byKind[kind] ??= { first: Infinity, last: 0, bytes: 0, count: 0, beforeReady: 0 });
    k.first = Math.min(k.first, r.start);
    k.last = Math.max(k.last, r.end);
    k.bytes += r.size;
    k.count++;
    if (r.end <= run.gameReady) k.beforeReady += r.size;
  }
  return {
    html: run.html,
    bridgeFile: byKind.bridge?.last ?? null,
    main: m.main,
    bridge: m.bridge,
    session: m.session,
    manifest: m.manifest,
    font: m.font,
    game: m.game,
    preloadStart: m['preload-start'],
    atlasesLast: byKind.atlas?.last ?? null,
    soundLast: byKind.sound?.last ?? null,
    preloadDone: m['preload-done'],
    firstFrame: m['first-frame'],
    hub: m.hub,
    hubZoom: m['hub-zoom'],
    roomCreate: m['room-create'],
    room: m.room,
    roomAssets: m['room-assets'],
    soundStart: m['sound-start'],
    soundDone: m['sound-done'],
    gameReady: run.gameReady,
    introFrames: run.introFrames,
    bytesBeforeReady: run.resources
      .filter((r) => r.end <= run.gameReady)
      .reduce((sum, r) => sum + r.size, 0),
    byKind,
  };
}

const median = (values) => {
  const list = values.filter((v) => typeof v === 'number').sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
};
const ms = (v) => (v === null || v === undefined ? '—' : `${Math.round(v)}`);
const kb = (v) => `${Math.round(v / 1024)} КБ`;

const ROWS = [
  ['html', 'HTML получен'],
  ['bridgeFile', 'файл Bridge (playgama-bridge.js) получен'],
  ['main', 'код игры запущен (main.js скачан и разобран)'],
  ['bridge', 'Bridge инициализирован'],
  ['session', 'сейв прочитан'],
  ['manifest', 'манифест арта получен'],
  ['font', 'шрифт готов'],
  ['game', 'Phaser создан'],
  ['preloadStart', 'экран загрузки: старт загрузки атласов'],
  ['atlasesLast', 'последний атлас получен'],
  ['soundLast', 'последний звук получен'],
  ['preloadDone', 'загрузка и декодирование завершены'],
  ['firstFrame', 'firstFrameReady (первый кадр)'],
  ['hub', 'хаб: сцена создана (первый запуск — дом)'],
  ['hubZoom', 'хаб: пролёт в окно начался'],
  ['roomCreate', 'комната: сцена создаётся (пролёт окончен)'],
  ['room', 'комната: запрос ленивых атласов'],
  ['roomAssets', 'комната: ленивые атласы получены'],
  ['gameReady', 'game_ready'],
  ['soundStart', 'звук: старт загрузки (после game_ready)'],
  ['soundDone', 'звук: загружен, музыка играет'],
];

const browser = await launch();
const report = { date: new Date().toISOString(), runs: RUNS, profiles: [] };
try {
  for (const profile of PROFILES) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      console.error(`${profile.key}: run ${i + 1}/${RUNS}…`);
      runs.push(stagesOf(await measure(browser, profile.conditions)));
    }
    const med = Object.fromEntries(ROWS.map(([key]) => [key, median(runs.map((r) => r[key]))]));
    med.bytesBeforeReady = median(runs.map((r) => r.bytesBeforeReady));
    const kinds = {};
    for (const kind of ['code', 'bridge', 'manifest', 'font', 'atlas', 'sound', 'other']) {
      const list = runs.map((r) => r.byKind[kind]).filter(Boolean);
      if (!list.length) continue;
      kinds[kind] = {
        count: median(list.map((k) => k.count)),
        bytes: median(list.map((k) => k.bytes)),
        beforeReady: median(list.map((k) => k.beforeReady)),
        first: median(list.map((k) => k.first)),
        last: median(list.map((k) => k.last)),
      };
    }
    report.profiles.push({
      ...profile,
      median: med,
      kinds,
      runs: runs.map((r) => r.gameReady),
      intro: runs.map((r) => r.introFrames),
    });
  }
} finally {
  await browser.close();
  server.close();
}

const lines = [
  '# load-audit',
  '',
  `Сборка \`${DIST_DIR}/\` (production), мок Bridge с весом настоящего файла, gzip для текста, холодный кэш, 360×640; медиана из ${RUNS} запусков, мс от начала навигации. ${report.date}`,
  '',
  `| Этап | ${report.profiles.map((p) => p.title).join(' | ')} |`,
  `| --- | ${report.profiles.map(() => '---:').join(' | ')} |`,
  ...ROWS.map(
    ([key, title]) => `| ${title} | ${report.profiles.map((p) => ms(p.median[key])).join(' | ')} |`,
  ),
  `| скачано до game_ready | ${report.profiles.map((p) => kb(p.median.bytesBeforeReady)).join(' | ')} |`,
  '',
  '## Файлы по видам (последний профиль)',
  '',
  '| Вид | Файлов | Всего | До game_ready | Первый старт, мс | Последний конец, мс |',
  '| --- | ---: | ---: | ---: | ---: | ---: |',
  ...Object.entries(report.profiles.at(-1)?.kinds ?? {}).map(
    ([kind, k]) =>
      `| ${kind} | ${k.count} | ${kb(k.bytes)} | ${kb(k.beforeReady)} | ${ms(k.first)} | ${ms(k.last)} |`,
  ),
  '',
  '## game_ready по запускам',
  '',
  ...report.profiles.map((p) => `- ${p.title}: ${p.runs.map(ms).join(', ')}`),
  '',
  '## Кадры от создания хаба до пролёта (пауза hubIntroHoldMs)',
  '',
  ...report.profiles.map(
    (p) =>
      `- ${p.title}: ${p.intro.map((f) => (f ? `${f.frames} кадров, самый долгий ${ms(f.maxGap)} мс` : '—')).join('; ')}`,
  ),
];
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT, `${lines.join('\n')}\n`);
writeFileSync(`${OUT_DIR}/report.json`, JSON.stringify(report, null, 2));
console.log(lines.join('\n'));
