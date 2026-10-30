// Synthesises the background track (12.12): a soft, warm loop of kalimba, electric piano and a pad.
// Offline, deterministic (seeded), own work dedicated to CC0 like the rest of the bank:
//   node tools/gen-music.mjs        -> audio/src/generated/calm-music.ogg
// Only sines with a few soft partials (no square or saw), attacks of 8 ms and longer, C major
// pentatonic over C - Am - F - G, 75 BPM, a light reverb, a low-pass at 7 kHz. The track is rendered
// on a circle (notes and the reverb tail wrap around the end), so the end runs into the beginning
// with no seam; `LOOP_SECONDS` is the period to put into sounds.json (`loopSeconds`).
// `node tools/check-audio.mjs` measures the result against the criteria of the brief.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const { path: FFMPEG } = createRequire(import.meta.url)('@ffmpeg-installer/ffmpeg');
const OUT_DIR = join('audio', 'src', 'generated');
const SAMPLE_RATE = 44100;
const BPM = 75;
const BEAT = 60 / BPM;
const BARS = 24;
const BEATS_PER_BAR = 4;
const LOOP_SECONDS = BARS * BEATS_PER_BAR * BEAT;
const N = Math.round(LOOP_SECONDS * SAMPLE_RATE);
const PEAK = 0.47; // -6.6 dBFS: leaves room for the encoder (the brief: peak not above -6 dB)
const LOW_PASS_HZ = 7000;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const midi = (note) => 440 * 2 ** ((note - 69) / 12);
const smooth = (t) => t * t * (3 - 2 * t);

/** Adds a note to the circular buffer: samples past the end wrap to the start. */
function addNote(buffer, startSeconds, seconds, gain, tone) {
  const start = Math.round(startSeconds * SAMPLE_RATE);
  const length = Math.round(seconds * SAMPLE_RATE);
  for (let i = 0; i < length; i++) {
    buffer[(start + i) % N] += gain * tone(i / SAMPLE_RATE);
  }
}

/** Kalimba: a sine with a bright partial that dies fast; a soft 12 ms attack. */
const kalimba = (hz) => (t) => {
  const attack = smooth(Math.min(1, t / 0.012));
  return (
    attack *
    (Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / 0.5) +
      0.22 * Math.sin(2 * Math.PI * hz * 4.0 * t) * Math.exp(-t / 0.07) +
      0.06 * Math.sin(2 * Math.PI * hz * 9.2 * t) * Math.exp(-t / 0.03))
  );
};

/** Electric piano: sine with soft 2nd and 3rd partials; the upper ones decay sooner. */
const epiano = (hz) => (t) => {
  const attack = smooth(Math.min(1, t / 0.014));
  return (
    attack *
    (Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / 1.1) +
      0.3 * Math.sin(2 * Math.PI * hz * 2 * t) * Math.exp(-t / 0.5) +
      0.08 * Math.sin(2 * Math.PI * hz * 3 * t) * Math.exp(-t / 0.25))
  );
};

/** Pad: three slightly detuned sines under a slow swell, `seconds` long. */
const pad = (hz, seconds) => (t) => {
  const swell = smooth(Math.min(1, t / 1.4)) * smooth(Math.min(1, (seconds - t) / 1.6));
  return (
    swell *
    (Math.sin(2 * Math.PI * hz * t) +
      0.6 * Math.sin(2 * Math.PI * hz * 1.003 * t + 1) +
      0.6 * Math.sin(2 * Math.PI * hz * 0.997 * t + 2))
  );
};

/** Bass: a round sine, 25 ms attack. */
const bass = (hz) => (t) =>
  smooth(Math.min(1, t / 0.025)) * Math.exp(-t / 1.3) * Math.sin(2 * Math.PI * hz * t);

// C - Am - F - G, four bars each; every four bars a new "verse".
const CHORDS = [
  { root: 36, tones: [60, 64, 67] }, // C
  { root: 33, tones: [57, 60, 64] }, // Am
  { root: 41, tones: [57, 60, 65] }, // F
  { root: 43, tones: [59, 62, 67] }, // G
];
const PENTATONIC = [60, 62, 64, 67, 69, 72, 74, 76, 79]; // C D E G A, two octaves
const RHYTHMS = [
  [0, 1.5, 2, 3],
  [0, 2, 3],
  [0.5, 1, 2.5],
  [0, 1, 2, 3.5],
  [1, 2],
  [0, 1.5, 3],
];

function render() {
  const dry = new Float32Array(N);
  const random = rng(2026);
  let pitch = 4; // index in PENTATONIC
  for (let bar = 0; bar < BARS; bar++) {
    const chord = CHORDS[Math.floor(bar / 4) % CHORDS.length];
    const barStart = bar * BEATS_PER_BAR * BEAT;
    const barSeconds = BEATS_PER_BAR * BEAT;
    // Pad: the chord under a swell over the whole bar.
    for (const note of chord.tones) {
      addNote(dry, barStart, barSeconds + 1.6, 0.03, pad(midi(note), barSeconds + 1.6));
    }
    // Bass on the first beat.
    addNote(dry, barStart, 3, 0.1, bass(midi(chord.root + 12)));
    // Electric piano: a slow arpeggio, soft.
    chord.tones.forEach((note, i) => {
      addNote(dry, barStart + i * BEAT, 2.4, 0.12, epiano(midi(note)));
    });
    // Kalimba melody on the pentatonic scale; rests every other bar of a verse.
    if (bar % 8 !== 7) {
      const rhythm = RHYTHMS[Math.floor(random() * RHYTHMS.length)];
      for (const beat of rhythm) {
        const step = Math.floor(random() * 5) - 2;
        pitch = Math.min(PENTATONIC.length - 1, Math.max(1, pitch + (step === 0 ? 1 : step)));
        addNote(
          dry,
          barStart + beat * BEAT,
          1.6,
          0.2 * (0.75 + 0.25 * random()),
          kalimba(midi(PENTATONIC[pitch])),
        );
      }
    }
  }
  return dry;
}

/** Schroeder reverb: damped combs in parallel, two all-passes in series. */
function reverb(x, wet) {
  const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((delay) => ({
    delay,
    feedback: 0.8,
    damp: 0.35,
  }));
  const sum = new Float32Array(x.length);
  for (const { delay, feedback, damp } of combs) {
    const line = new Float32Array(delay);
    let low = 0;
    let index = 0;
    for (let i = 0; i < x.length; i++) {
      const echoed = line[index];
      low = echoed * (1 - damp) + low * damp;
      line[index] = x[i] + low * feedback;
      index = (index + 1) % delay;
      sum[i] += echoed / combs.length;
    }
  }
  let out = sum;
  for (const [delay, gain] of [
    [556, 0.5],
    [225, 0.5],
  ]) {
    const line = new Float32Array(delay);
    let index = 0;
    const y = new Float32Array(out.length);
    for (let i = 0; i < out.length; i++) {
      const delayed = line[index];
      const v = out[i] - gain * delayed;
      line[index] = v;
      y[i] = delayed + gain * v;
      index = (index + 1) % delay;
    }
    out = y;
  }
  return x.map((v, i) => v + out[i] * wet);
}

function onePole(x, hz) {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / SAMPLE_RATE);
  const y = new Float32Array(x.length);
  let s = 0;
  for (let i = 0; i < x.length; i++) y[i] = s += k * (x[i] - s);
  return y;
}

function wavOf(x) {
  const data = Buffer.alloc(x.length * 2);
  x.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

// Render three periods end to end, process, keep the middle one: the reverb and the filters have
// settled and their tails of the previous round are inside it, so the seam is continuous.
const dry = render();
const tripled = new Float32Array(N * 3);
for (let round = 0; round < 3; round++) tripled.set(dry, round * N);
let wet = reverb(tripled, 0.55);
wet = onePole(onePole(wet, LOW_PASS_HZ), LOW_PASS_HZ);
const high = onePole(wet, 35);
const middle = wet.slice(N, 2 * N).map((v, i) => v - high[N + i]);
let peak = 0;
for (const v of middle) peak = Math.max(peak, Math.abs(v));
const track = middle.map((v) => (v * PEAK) / peak);

mkdirSync(OUT_DIR, { recursive: true });
const wav = join(OUT_DIR, 'calm-music.wav');
const ogg = join(OUT_DIR, 'calm-music.ogg');
writeFileSync(wav, wavOf(track));
const run = spawnSync(
  FFMPEG,
  ['-v', 'error', '-y', '-i', wav, '-c:a', 'libvorbis', '-q:a', '4', ogg],
  {
    encoding: 'utf8',
  },
);
rmSync(wav);
if (run.status !== 0) {
  console.error(run.stderr);
  process.exit(1);
}
console.log(`generated ${ogg}, loopSeconds ${LOOP_SECONDS.toFixed(3)}`);
