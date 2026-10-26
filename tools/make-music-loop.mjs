// Makes the background track loop without a seam: node tools/make-music-loop.mjs <in.mp3> <out.ogg> [period-seconds]
//
// The source (Calm Loop, wipics, OpenGameArt, CC0) is a 32-beat loop that was exported with the
// first hit of the next round cut off at its end and ~0.16 s of silence after it: played as a file
// it drops out at the end and starts over (the hits are at 0.03 s and ~19.21 s, so the period is
// ~19.19 s). The loop here is the first `period` seconds; the cut-off start of the next round that
// follows it is crossfaded (equal power) into the start, so the end runs into the beginning.
// Peak is set to 0.89 so that the encoder does not clip; the level is set in sounds.json.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const { path: FFMPEG } = createRequire(import.meta.url)('@ffmpeg-installer/ffmpeg');
const [input, output, periodArg] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node tools/make-music-loop.mjs <in.mp3> <out.ogg> [period-seconds]');
  process.exit(1);
}
const SAMPLE_RATE = 44100;
const CHANNELS = 2;
const PERIOD = Number(periodArg ?? 19.19);
const SILENCE = 0.002;
const PEAK = 0.89;

const decoded = spawnSync(
  FFMPEG,
  [
    '-v',
    'error',
    '-i',
    input,
    '-ac',
    String(CHANNELS),
    '-ar',
    String(SAMPLE_RATE),
    '-f',
    'f32le',
    '-',
  ],
  { maxBuffer: 1 << 28 },
);
if (decoded.status !== 0) throw new Error(String(decoded.stderr));
const raw = new Float32Array(
  decoded.stdout.buffer,
  decoded.stdout.byteOffset,
  decoded.stdout.length / 4,
);
const frames = raw.length / CHANNELS;

let end = frames - 1;
while (
  end > 0 &&
  Math.abs(raw[end * CHANNELS]) < SILENCE &&
  Math.abs(raw[end * CHANNELS + 1]) < SILENCE
)
  end--;
const period = Math.round(PERIOD * SAMPLE_RATE);
const overlap = end + 1 - period;
if (overlap <= 0)
  throw new Error(`the sound ends at ${end / SAMPLE_RATE} s, before the period ${PERIOD} s`);

const out = new Float32Array(period * CHANNELS);
out.set(raw.subarray(0, period * CHANNELS));
for (let i = 0; i < overlap; i++) {
  const t = (i + 0.5) / overlap;
  const head = Math.sin((t * Math.PI) / 2);
  const tail = Math.cos((t * Math.PI) / 2);
  for (let c = 0; c < CHANNELS; c++) {
    out[i * CHANNELS + c] = raw[i * CHANNELS + c] * head + raw[(period + i) * CHANNELS + c] * tail;
  }
}
let peak = 0;
for (const v of out) peak = Math.max(peak, Math.abs(v));
const gain = PEAK / peak;
for (let i = 0; i < out.length; i++) out[i] *= gain;

const encoded = spawnSync(
  FFMPEG,
  [
    '-v',
    'error',
    '-y',
    '-f',
    'f32le',
    '-ar',
    String(SAMPLE_RATE),
    '-ac',
    String(CHANNELS),
    '-i',
    '-',
    '-c:a',
    'libvorbis',
    '-q:a',
    '3',
    output,
  ],
  { input: Buffer.from(out.buffer) },
);
if (encoded.status !== 0) throw new Error(String(encoded.stderr));
console.log(
  `${output}: ${(period / SAMPLE_RATE).toFixed(3)} s, crossfade ${((overlap / SAMPLE_RATE) * 1000).toFixed(0)} ms, gain ${gain.toFixed(3)}`,
);
