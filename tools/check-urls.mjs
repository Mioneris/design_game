// T14: fails on external URLs in dist. Playables forbids external requests.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIST_DIR, fail, listFiles } from './lib.mjs';

const TEXT_EXTENSIONS = /\.(html|js|mjs|css|json|svg|txt|webmanifest)$/;
const URL_PATTERN = /https?:\/\/[^\s"'`<>\\)]+/g;
// Protocol-relative URLs are only checked in markup/styles: in JS `//` is mostly comments/base64.
const MARKUP = /\.(html|css|svg)$/;
const PROTOCOL_RELATIVE = /(?:src|href|action|url\()\s*=?\s*["']?\s*\/\/[a-z0-9.-]+/gi;

// Allowed prefixes. Each entry says why it is not a network request or is a permitted SDK.
const ALLOWED = [
  { prefix: 'http://www.w3.org/', why: 'XML namespace identifier, not fetched' },
  {
    prefix: 'https://phaser.io',
    why: 'Phaser console banner and default gameURL string, not fetched',
  },
  { prefix: 'https://www.youtube.com/game_api/', why: 'YouTube Playables SDK' },
];

// Playgama Bridge (R1, docs/PLAYABLES.md В.1): the runtime holds the loaders of other platforms'
// SDKs, each run only on its own platform. The file is third-party code taken as it is, so it is
// skipped by exact name, and only while it is byte for byte the file of the installed package:
// the skip must not hide an edit of ours.
const BRIDGE_FILE = 'playgama-bridge.js';
const BRIDGE_SOURCE = 'node_modules/@playgama/bridge/dist/playgama-bridge.js';

if (!existsSync(DIST_DIR)) fail(`${DIST_DIR}/ not found, run the build first`);

const bridgeInDist = join(DIST_DIR, BRIDGE_FILE);
if (existsSync(bridgeInDist) && !readFileSync(bridgeInDist).equals(readFileSync(BRIDGE_SOURCE))) {
  fail(`${BRIDGE_FILE} in ${DIST_DIR}/ differs from ${BRIDGE_SOURCE}`);
}

const violations = [];
for (const file of listFiles(DIST_DIR)) {
  if (!TEXT_EXTENSIONS.test(file.path) || file.path === BRIDGE_FILE) continue;
  const text = readFileSync(join(DIST_DIR, file.path), 'utf8');
  const found = text.match(URL_PATTERN) ?? [];
  if (MARKUP.test(file.path)) found.push(...(text.match(PROTOCOL_RELATIVE) ?? []));
  for (const url of found) {
    if (!ALLOWED.some((a) => url.startsWith(a.prefix))) violations.push(`${file.path}: ${url}`);
  }
}

if (violations.length > 0) {
  console.error(violations.join('\n'));
  fail(`${violations.length} external URL(s) in ${DIST_DIR}/`);
}
console.log('OK: no external URLs in dist');
