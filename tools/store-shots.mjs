#!/usr/bin/env node
// Store screenshots and covers (Р4b): the shipped build (dist/ of `npm run build`) on the mock Bridge
// of the release audit plays one order of a fixed scenario; its frames in 1080×1920, 1920×1080 and
// 800×800 go to store/screenshots/, three covers (a real frame + the listing's title in Rubik) to
// store/covers/. Every file is checked for its exact size and weight; a breach fails the run.
// `npm run store-shots` builds first. `--layout A|B|C`: the covers' composition (A by default);
// `--previews <dir>`: all three compositions, reduced, for HQ to compare.
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { DIST_DIR, MB, fail, formatMb, listFiles } from './lib.mjs';
import { launch, startPreview } from './release-audit/harness.mjs';
import { COVER_SIZES, DEFAULT_LAYOUT, LAYOUT_IDS, renderCovers } from './store-shots/covers.mjs';
import { FORMATS, MOMENTS, SCENARIO, playAndShoot } from './store-shots/scenario.mjs';

const OUT_DIR = 'store';
const SHOTS_DIR = `${OUT_DIR}/screenshots`;
const COVERS_DIR = `${OUT_DIR}/covers`;
const PORT = 5195;
/** The listing's limit for a cover (docs/RELEASE-PLAN.md 4b.2); screenshots are held to it too. */
const MAX_BYTES = 10 * MB;
const MIN_SHOTS_PER_FORMAT = 3;
const PREVIEW_WIDTH = 480;

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const LAYOUT = option('layout') ?? DEFAULT_LAYOUT;
const PREVIEWS = option('previews');
if (!LAYOUT_IDS.includes(LAYOUT)) fail(`--layout ${LAYOUT}: one of ${LAYOUT_IDS.join(', ')}`);

// The shots are of the release: a production build with Bridge beside it and no dev panel.
for (const file of ['index.html', 'playgama-bridge.js']) {
  if (!existsSync(`${DIST_DIR}/${file}`)) fail(`${DIST_DIR}/${file} missing: run npm run build`);
}
const devFile = listFiles(DIST_DIR).find(
  (f) =>
    /(^|\/)gallery(\/|\.|-)/i.test(f.path) ||
    (/\.(js|html)$/.test(f.path) &&
      readFileSync(`${DIST_DIR}/${f.path}`, 'utf8').includes('dev-panel')),
);
if (devFile)
  fail(`${DIST_DIR}/${devFile.path}: a preview build (dev panel or gallery); run npm run build`);

/** Lossless PNG at the strongest compression: the pixels stay the game's. */
const pack = (png) => sharp(png).png({ compressionLevel: 9, effort: 10 }).toBuffer();

const server = await startPreview(PORT);
const browser = await launch();
let shot;
const covers = new Map();
try {
  console.error('store-shots: сценарий заказа…');
  shot = await playAndShoot(browser, server.url);
  for (const layout of PREVIEWS ? LAYOUT_IDS : [LAYOUT]) {
    console.error(`store-shots: обложки ${layout}…`);
    covers.set(layout, await renderCovers(browser, shot.frames, layout));
  }
} finally {
  await browser.close();
  server.stop();
}
if (shot.errors.length) fail(`the game logged errors:\n  - ${shot.errors.join('\n  - ')}`);
if (shot.outside.length) fail(`requests outside the origin: ${shot.outside.join(', ')}`);

for (const dir of [SHOTS_DIR, COVERS_DIR]) rmSync(dir, { recursive: true, force: true });
mkdirSync(SHOTS_DIR, { recursive: true });
mkdirSync(COVERS_DIR, { recursive: true });
const written = [];
const storeMoments = MOMENTS.filter((m) => m.store);
for (const format of FORMATS) {
  storeMoments.forEach((moment, i) => {
    const f = shot.frames.find((x) => x.format === format && x.moment === moment.id);
    if (!f) fail(`no frame ${moment.id} in ${format.id}`);
    const path = `${SHOTS_DIR}/${format.id}-${format.width}x${format.height}-${i + 1}-${moment.id}.png`;
    written.push({
      path,
      kind: 'screenshot',
      format,
      expect: format,
      png: f.png,
      caption: moment.caption,
    });
  });
}
for (const { size, png } of covers.get(LAYOUT)) {
  const path = `${COVERS_DIR}/cover-${size.width}x${size.height}.png`;
  written.push({
    path,
    kind: 'cover',
    expect: size,
    png,
    caption: `обложка, композиция ${LAYOUT}`,
  });
}
for (const file of written) writeFileSync(file.path, await pack(file.png));

if (PREVIEWS) {
  mkdirSync(PREVIEWS, { recursive: true });
  for (const [layout, list] of covers) {
    for (const { size, png } of list) {
      const path = `${PREVIEWS}/cover-${layout}-${size.width}x${size.height}.png`;
      writeFileSync(
        path,
        await sharp(png).resize({ width: PREVIEW_WIDTH }).png({ compressionLevel: 9 }).toBuffer(),
      );
    }
  }
}

// The checks, on the files as written: the format, the exact size, the weight, the count.
const problems = [];
const rows = [];
for (const file of written) {
  const meta = await sharp(file.path).metadata();
  const bytes = statSync(file.path).size;
  const ok =
    meta.format === 'png' &&
    meta.width === file.expect.width &&
    meta.height === file.expect.height &&
    bytes <= MAX_BYTES;
  if (!ok)
    problems.push(
      `${file.path}: ${meta.format} ${meta.width}×${meta.height}, ${formatMb(bytes)} (need png ${file.expect.width}×${file.expect.height}, ≤ ${formatMb(MAX_BYTES)})`,
    );
  rows.push(
    `| \`${file.path}\` | ${meta.width}×${meta.height} | ${formatMb(bytes)} | ${ok ? 'ок' : '**нет**'} |`,
  );
}
for (const format of FORMATS) {
  const count = written.filter((f) => f.format === format).length;
  if (count < MIN_SHOTS_PER_FORMAT)
    problems.push(`${format.id}: ${count} screenshots, need ≥ ${MIN_SHOTS_PER_FORMAT}`);
}
for (const size of COVER_SIZES) {
  if (!written.some((f) => f.kind === 'cover' && f.expect === size))
    problems.push(`no cover ${size.width}×${size.height}`);
}

const lines = [
  '# store-shots',
  '',
  `Сборка \`${DIST_DIR}/\` (production, мок Bridge). Заказ: ${shot.order}. Сценарий: заказов до него ${SCENARIO.ordersBefore}, убрано к кадру уборки ${SCENARIO.cleanedForShot.length}, зон к кадру обстановки ${SCENARIO.zonesForShot}. Обложки: композиция ${LAYOUT}.`,
  '',
  '| Файл | Размер | Вес | Итог |',
  '| --- | --- | --- | --- |',
  ...rows,
];
writeFileSync(`${OUT_DIR}/README.md`, `${lines.join('\n')}\n`);
console.log(lines.slice(4).join('\n'));
if (problems.length) fail(`store files break the rules:\n  - ${problems.join('\n  - ')}`);
console.log(`store-shots: ok, ${written.length} files in ${OUT_DIR}/`);
