// Packs a production build into room-flip.zip. Refuses dev panel or gallery content in dist.
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { DIST_DIR, MB, fail, formatMb, listFiles } from './lib.mjs';

const OUT_FILE = 'room-flip.zip';
const ZIP_LIMIT = 200 * MB;
const DEV_MARKER = 'dev-panel';

if (!existsSync(DIST_DIR)) fail(`${DIST_DIR}/ not found, run the build first`);

const files = listFiles(DIST_DIR).filter((f) => !f.path.endsWith('.map'));

const gallery = files.find((f) => /(^|\/)gallery(\/|\.|-)/i.test(f.path));
if (gallery) fail(`${gallery.path} must not ship in the ZIP (gallery is dev-only)`);

const devLeak = files.find(
  (f) =>
    /\.(js|html)$/.test(f.path) &&
    readFileSync(join(DIST_DIR, f.path), 'utf8').includes(DEV_MARKER),
);
if (devLeak)
  fail(`${devLeak.path} contains the dev panel; pack a production build (npm run build)`);

// A release build carries Bridge: its runtime and its config, both beside index.html (S1, S2).
for (const required of ['index.html', 'playgama-bridge.js', 'playgama-bridge-config.json']) {
  if (!files.some((f) => f.path === required)) {
    fail(`${required} is missing in ${DIST_DIR}/; pack a production build (npm run build)`);
  }
}

const entries = Object.fromEntries(
  files.map((f) => [f.path, readFileSync(join(DIST_DIR, f.path))]),
);
writeFileSync(OUT_FILE, zipSync(entries, { level: 9 }));

const size = statSync(OUT_FILE).size;
console.log(`${OUT_FILE}: ${formatMb(size)} (${files.length} files, limit ${formatMb(ZIP_LIMIT)})`);
if (size > ZIP_LIMIT) fail(`ZIP exceeds ${formatMb(ZIP_LIMIT)}`);
