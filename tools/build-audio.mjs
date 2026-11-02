// Audio pipeline. The sounds referenced by src/content/sounds.json are published to dist/audio/ as Ogg
// Vorbis plus a copy in M4A (AAC), which iOS Safari plays and Ogg it does not.
// Sources (recordings, never edited) live in audio/src/<pack>/*.ogg|mp3; the bank names the published
// URLs, `audio/<pack>/<file>.ogg`. A file listed in audio/process.json is processed on the way
// (cut a hit out of a longer file, shift pitch, cut silence, cut to length, fades, peak normalised,
// glued for loops) with ffmpeg filters atrim / asetrate / afade / volume / acrossfade; a file not
// listed is published as it is.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

export const AUDIO_SRC_DIR = 'audio/src';
export const PROCESS_FILE = 'audio/process.json';
export const SOUNDS_FILE = 'src/content/sounds.json';
export const CACHE_DIR = join('.cache', 'audio');
const AAC_BITRATE = '96k';
const RATE = 44100;
/** Bump when the processing steps change, so the cache is not reused. */
const PIPELINE_VERSION = 8;
/** Published URL prefix (relative to the site root); the files of a build hang under it. */
export const PUBLISHED_PREFIX = 'audio/';

export const CONTENT_TYPES = { '.ogg': 'audio/ogg', '.m4a': 'audio/mp4' };
const SOURCE_EXTENSIONS = ['.ogg', '.mp3'];

export class AudioBuildError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AudioBuildError';
  }
}

let ffmpegPath = null;
export function ffmpeg() {
  ffmpegPath ??= createRequire(import.meta.url)('@ffmpeg-installer/ffmpeg').path;
  return ffmpegPath;
}

function run(args) {
  const result = spawnSync(ffmpeg(), ['-v', 'error', '-y', ...args], {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  if (result.status !== 0) throw new AudioBuildError(`ffmpeg ${args.join(' ')}: ${result.stderr}`);
  return result;
}

/** The processing table: { defaults, files }. */
export function processTable(file = PROCESS_FILE) {
  return JSON.parse(readFileSync(file, 'utf8'));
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

/** `audio/p/f.m4a` -> `p/f`: the name that process.json and the source folder know. */
export function nameOf(url) {
  if (!url.startsWith(PUBLISHED_PREFIX))
    throw new AudioBuildError(`${url}: not under ${PUBLISHED_PREFIX}`);
  const extension = url.slice(url.lastIndexOf('.'));
  if (!(extension in CONTENT_TYPES)) throw new AudioBuildError(`${url}: expected .ogg or .m4a`);
  return url.slice(PUBLISHED_PREFIX.length, -extension.length);
}

/** The file in audio/src for a name (`pack/file`), Ogg or MP3; the Ogg path when neither exists. */
export function sourceFile(name) {
  for (const extension of SOURCE_EXTENSIONS) {
    const path = join(AUDIO_SRC_DIR, `${name}${extension}`);
    if (existsSync(path)) return path;
  }
  return join(AUDIO_SRC_DIR, `${name}.ogg`);
}

/** Source file a published URL comes from (`audio/p/f.m4a` and `.ogg` share one source). */
export function sourceOf(url) {
  const name = nameOf(url);
  const entry = processTable().files[name];
  return sourceFile(entry?.sources?.[0] ?? entry?.source ?? name);
}

/** The names of all source files that process.json and the bank use (for the "no strays" check). */
export function usedSources(soundsFile = SOUNDS_FILE) {
  const table = processTable();
  const used = new Set();
  for (const url of bankUrls(soundsFile)) {
    const name = nameOf(url);
    const entry = table.files[name];
    if (!entry) used.add(sourceFile(name));
    else for (const source of entry.sources ?? [entry.source ?? name]) used.add(sourceFile(source));
  }
  return used;
}

function hashOf(parts) {
  const hash = createHash('sha1');
  for (const part of parts) hash.update(part);
  return hash.digest('hex').slice(0, 16);
}

function cut(name, entry, defaults) {
  const sources = (entry.sources ?? [entry.source ?? name]).map(sourceFile);
  for (const source of sources) {
    if (!existsSync(source)) throw new AudioBuildError(`${name}: no source file ${source}`);
  }
  return { channels: 1, ...defaults, ...entry, sources };
}

/** Cut the silence off both ends (the tail through a reversed copy). */
const TRIM_SILENCE =
  'silenceremove=start_periods=1:start_threshold=-50dB,areverse,' +
  'silenceremove=start_periods=1:start_threshold=-50dB,areverse,' +
  // silenceremove leaves the time stamps where they were: count from zero again, or atrim cuts too much.
  `asetpts=N/${RATE}/TB`;

/** Step A: cut silence, glue the sources, cut to length. A float WAV, the exact length is read from its size. */
function stepA(spec, wav) {
  const filter = [];
  spec.sources.forEach((_, i) => {
    const chain = [`aresample=${RATE}`];
    // `start`: the moment (s) the wanted hit or phrase begins in a longer recording.
    if (spec.start) chain.push(`atrim=start=${spec.start}`, `asetpts=N/${RATE}/TB`);
    // `pitch`: semitones, by playing the samples at another rate (speed follows, as with a tape).
    if (spec.pitch)
      chain.push(`asetrate=${Math.round(RATE * 2 ** (spec.pitch / 12))}`, `aresample=${RATE}`);
    if (spec.trimSilence !== false) chain.push(TRIM_SILENCE);
    filter.push(`[${i}:a]${chain.join(',')}[s${i}]`);
  });
  let last = 's0';
  for (let i = 1; i < spec.sources.length; i++) {
    const out = `j${i}`;
    filter.push(`[${last}][s${i}]acrossfade=d=${spec.crossfade ?? 0.08}[${out}]`);
    last = out;
  }
  if (spec.duration) {
    // atrim cuts; apad + atrim again make a loop that is a little short exactly `duration` long.
    filter.push(
      `[${last}]apad=whole_len=${Math.round(spec.duration * RATE)},atrim=end=${spec.duration}[end]`,
    );
    last = 'end';
  }
  run([
    ...spec.sources.flatMap((source) => ['-i', source]),
    '-filter_complex',
    filter.join(';'),
    '-map',
    `[${last}]`,
    '-vn',
    '-ac',
    String(spec.channels),
    '-c:a',
    'pcm_f32le',
    wav,
  ]);
}

function wavSeconds(wav) {
  const probe = spawnSync(ffmpeg(), ['-hide_banner', '-i', wav], { encoding: 'utf8' }).stderr;
  const match = /Duration: (\d+):(\d+):(\d+\.\d+)/.exec(probe);
  if (!match) throw new AudioBuildError(`${wav}: no duration`);
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/**
 * Peak of the file in dBFS, decoded the way check-audio does it (`-ac 1`, float): the mono mix is
 * the louder one for a stereo file. Not volumedetect (clips at 0 dB, recordings go over it) and not
 * astats (mixes down with other weights).
 */
function peakDb(input, filter) {
  const result = spawnSync(
    ffmpeg(),
    [
      '-v',
      'error',
      '-i',
      input,
      '-af',
      filter.replace(/,$/, '') || 'anull',
      '-ac',
      '1',
      '-f',
      'f32le',
      '-',
    ],
    { maxBuffer: 1 << 29 },
  );
  if (result.status !== 0) throw new AudioBuildError(`${input}: ${result.stderr}`);
  const bytes = result.stdout;
  const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return 20 * Math.log10(Math.max(peak, 1e-9));
}

/**
 * The processed Ogg of a name (cached by the bytes of the sources and the entry).
 * Steps: A (silence, glue, length) -> fades -> peak measured -> gain -> libvorbis.
 */
export function processedOgg(name, table = processTable()) {
  const entry = table.files[name];
  if (!entry) throw new AudioBuildError(`${name}: not in ${PROCESS_FILE}`);
  const spec = cut(name, entry, table.defaults ?? {});
  const key = hashOf([
    String(PIPELINE_VERSION),
    JSON.stringify(spec),
    ...spec.sources.map((source) => readFileSync(source)),
  ]);
  mkdirSync(CACHE_DIR, { recursive: true });
  const ogg = join(CACHE_DIR, `${key}.ogg`);
  if (existsSync(ogg)) return ogg;

  // The process id in the temp names: two builds at once (dev server and a check) must not share a file.
  const wav = join(CACHE_DIR, `${key}.${process.pid}.a.wav`);
  stepA(spec, wav);
  const seconds = wavSeconds(wav);
  const fades = [];
  if (spec.fadeIn) fades.push(`afade=t=in:st=0:d=${spec.fadeIn}`);
  if (spec.fadeOut) {
    const start = Math.max(0, seconds - spec.fadeOut).toFixed(4);
    fades.push(`afade=t=out:st=${start}:d=${spec.fadeOut}`);
  }
  // Optional low-pass (Hz, 2 poles): takes the hiss off a recording that is too bright for its class.
  if (spec.lowpass) fades.push(`lowpass=f=${spec.lowpass}:p=2`);
  const faded = fades.length > 0 ? `${fades.join(',')},` : '';
  const tmp = join(CACHE_DIR, `${key}.${process.pid}.tmp.ogg`);
  let gain = spec.peakDb - peakDb(wav, faded);
  // The encoder overshoots a little (recordings re-encoded more): measure the Ogg and correct once.
  for (let attempt = 0; attempt < 2; attempt++) {
    run([
      '-i',
      wav,
      '-af',
      `${faded}volume=${gain.toFixed(3)}dB`,
      '-vn',
      '-c:a',
      'libvorbis',
      '-q:a',
      String(spec.quality),
      tmp,
    ]);
    const over = peakDb(tmp, '') - spec.peakDb;
    if (over <= 0.05) break;
    gain -= over;
  }
  renameSync(tmp, ogg);
  rmSync(wav);
  return ogg;
}

/** The Ogg a name publishes: processed, or the source itself when process.json is silent about it. */
export function oggPathOf(name, table = processTable()) {
  if (table.files[name]) return processedOgg(name, table);
  const source = sourceFile(name);
  if (!existsSync(source)) throw new AudioBuildError(`${name}: no source file ${source}`);
  if (!source.endsWith('.ogg')) throw new AudioBuildError(`${source}: list it in ${PROCESS_FILE}`);
  return source;
}

function toM4a(source, bitrate = AAC_BITRATE) {
  const bytes = readFileSync(source);
  const key = createHash('sha1').update(bytes).update(bitrate).digest('hex').slice(0, 16);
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
      bitrate,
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
  const ogg = oggPathOf(nameOf(url));
  if (statSync(ogg).size === 0) throw new AudioBuildError(`${url}: empty`);
  const bitrate = processTable().files[nameOf(url)]?.aacBitrate;
  return url.endsWith('.m4a') ? toM4a(ogg, bitrate) : readFileSync(ogg);
}

/** The Ogg on disk behind a URL (for the checks): the processed file as published. */
export function publishedOgg(url) {
  return oggPathOf(nameOf(url));
}

/** All files of the bank as { path, data } for the bundle. */
export function buildAudio(soundsFile = SOUNDS_FILE) {
  return bankUrls(soundsFile).map((path) => ({ path, data: fileOf(path) }));
}
