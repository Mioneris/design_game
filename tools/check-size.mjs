// T13: fails when the startup payload exceeds 15 MB (our half of the 30 MB Playables limit).
// Startup payload = everything in dist except `lazy/` (on-demand packs, e.g. room atlases, from Ф3).
import { existsSync } from 'node:fs';
import { DIST_DIR, MB, fail, formatMb, listFiles } from './lib.mjs';

const STARTUP_LIMIT = 15 * MB;
const FILE_LIMIT = 30 * MB;
const LAZY_PREFIX = 'lazy/';

if (!existsSync(DIST_DIR)) fail(`${DIST_DIR}/ not found, run the build first`);

const files = listFiles(DIST_DIR);
const startup = files.filter((f) => !f.path.startsWith(LAZY_PREFIX));
const startupSize = startup.reduce((sum, f) => sum + f.size, 0);
const lazySize = files.reduce((sum, f) => sum + f.size, 0) - startupSize;

console.log(
  `startup: ${formatMb(startupSize)} in ${startup.length} files (limit ${formatMb(STARTUP_LIMIT)})`,
);
console.log(`lazy:    ${formatMb(lazySize)}`);
// The sounds ship twice (Ogg and M4A, one of them is played), so their share is worth a line.
const audio = files.filter((f) => f.path.startsWith('audio/'));
const audioSize = audio.reduce((sum, f) => sum + f.size, 0);
console.log(`audio:   ${formatMb(audioSize)} in ${audio.length} files (part of startup)`);

const tooBig = files.find((f) => f.size >= FILE_LIMIT);
if (tooBig)
  fail(`${tooBig.path} is ${formatMb(tooBig.size)}, single file limit is ${formatMb(FILE_LIMIT)}`);
if (startupSize > STARTUP_LIMIT)
  fail(`startup payload ${formatMb(startupSize)} exceeds ${formatMb(STARTUP_LIMIT)}`);
console.log('OK');
