// Packs a production build into scrub-and-style-<version>.zip (package.json, Р6c). Refuses dev panel or gallery content in dist, then
// reads the archive back and checks what the Playgama console checks (R6, tools/zip-rules.mjs).
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync, zipSync } from 'fflate';
import { DIST_DIR, MB, fail, formatMb, listFiles } from './lib.mjs';
import { MAX_FILES, zipProblems } from './zip-rules.mjs';

const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
/** The version in the name: the sandbox and the console tell the uploads apart by it (Р6c). */
const OUT_FILE = `${name}-${version}.zip`;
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

const entries = Object.fromEntries(
  files.map((f) => [f.path, readFileSync(join(DIST_DIR, f.path))]),
);
writeFileSync(OUT_FILE, zipSync(entries, { level: 9 }));

// The archive as written, not the folder: what the console will open.
const packed = unzipSync(readFileSync(OUT_FILE));
const names = Object.keys(packed).filter((name) => !name.endsWith('/'));
const config = packed['playgama-bridge-config.json'];
const problems = zipProblems(names, config ? strFromU8(config) : undefined);
const size = statSync(OUT_FILE).size;
const unpacked = names.reduce((sum, name) => sum + packed[name].length, 0);
console.log(
  `${OUT_FILE}: ${size} bytes (${formatMb(size)}, limit ${formatMb(ZIP_LIMIT)}); ` +
    `${names.length} files (limit ${MAX_FILES}), ${unpacked} bytes unpacked`,
);
if (size > ZIP_LIMIT) problems.push(`ZIP exceeds ${formatMb(ZIP_LIMIT)}`);
if (problems.length > 0) fail(`the ZIP breaks the platform rules:\n  - ${problems.join('\n  - ')}`);
console.log(
  'zip rules: ok (index.html at the root, names [A-Za-z0-9._-], no system files, config)',
);
