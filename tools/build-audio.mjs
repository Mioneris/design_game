// Audio pipeline: the sounds referenced by src/content/sounds.json go to dist/audio/ as they are
// (Ogg Vorbis) and converted to AAC in an M4A container, which iOS Safari plays and Ogg it does not.
// Sources live in audio/src/<pack>/*.ogg; the bank names the published URLs, `audio/<pack>/<file>.ogg`.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

export const AUDIO_SRC_DIR = 'audio/src';
export const SOUNDS_FILE = 'src/content/sounds.json';
export const CACHE_DIR = join('.cache', 'audio');
const AAC_BITRATE = '96k';
/** Published URL prefix (relative to the site root); the files of a build hang under it. */
export const PUBLISHED_PREFIX = 'audio/';

export const CONTENT_TYPES = { '.ogg': 'audio/ogg', '.m4a': 'audio/mp4' };

export class AudioBuildError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AudioBuildError';
  }
}

let ffmpegPath = null;
function ffmpeg() {
  ffmpegPath ??= createRequire(import.meta.url)('@ffmpeg-installer/ffmpeg').path;
  return ffmpegPath;
}

/** Every URL the bank lists, de-duplicated. */
export function bankUrls(soundsFile = SOUNDS_FILE) {
  const bank = JSON.parse(readFileSync(soundsFile, 'utf8'));
  const urls = new Set();
  for (const sound of Object.values(bank.sounds)) {
    for (const variant of sound.variants) for (const url of variant) urls.add(url);
  }
  return [...urls].sort();
}

/** Source file (the Ogg) a published URL comes from: `audio/p/f.m4a` and `audio/p/f.ogg` share `p/f.ogg`. */
export function sourceOf(url) {
  if (!url.startsWith(PUBLISHED_PREFIX))
    throw new AudioBuildError(`${url}: not under ${PUBLISHED_PREFIX}`);
  const extension = url.slice(url.lastIndexOf('.'));
  if (!(extension in CONTENT_TYPES)) throw new AudioBuildError(`${url}: expected .ogg or .m4a`);
  return join(AUDIO_SRC_DIR, `${url.slice(PUBLISHED_PREFIX.length, -extension.length)}.ogg`);
}

function toM4a(source) {
  const bytes = readFileSync(source);
  const key = createHash('sha1').update(bytes).update(AAC_BITRATE).digest('hex').slice(0, 16);
  const cached = join(CACHE_DIR, `${key}.m4a`);
  if (existsSync(cached)) return readFileSync(cached);
  mkdirSync(CACHE_DIR, { recursive: true });
  // -vn: no cover art stream; faststart: the index first so the file decodes as it arrives.
  const run = spawnSync(
    ffmpeg(),
    [
      '-v',
      'error',
      '-y',
      '-i',
      source,
      '-vn',
      '-c:a',
      'aac',
      '-b:a',
      AAC_BITRATE,
      '-movflags',
      '+faststart',
      cached,
    ],
    { encoding: 'utf8' },
  );
  if (run.status !== 0) throw new AudioBuildError(`ffmpeg failed on ${source}: ${run.stderr}`);
  return readFileSync(cached);
}

/** The bytes of one published URL. */
export function fileOf(url) {
  const source = sourceOf(url);
  if (!existsSync(source)) throw new AudioBuildError(`${url}: no source file ${source}`);
  return url.endsWith('.m4a') ? toM4a(source) : readFileSync(source);
}

/** All files of the bank as { path, data } for the bundle. */
export function buildAudio(soundsFile = SOUNDS_FILE) {
  return bankUrls(soundsFile).map((path) => ({ path, data: fileOf(path) }));
}
