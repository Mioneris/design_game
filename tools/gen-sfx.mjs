// Synthesises the sounds that no CC0 pack has in the right softness: magnet, zoom, curtain, brush
// loop, paper crumple, pattern swap, coin tick, star note, ready ping. The output is committed in
// audio/src/generated/, so a normal build does not run this; run `node tools/gen-sfx.mjs` after
// changing a recipe. Deterministic (seeded noise). Own work, dedicated to CC0 like the rest of the bank.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const { path: FFMPEG } = createRequire(import.meta.url)('@ffmpeg-installer/ffmpeg');
const OUT_DIR = join('audio', 'src', 'generated');
const SAMPLE_RATE = 44100;
const PEAK = 0.7; // about -3 dBFS: loudness between sounds is set in sounds.json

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

const samples = (seconds) => new Float32Array(Math.round(seconds * SAMPLE_RATE));
const white = (n, random) => Float32Array.from({ length: n }, () => random() * 2 - 1);
const smooth = (t) => t * t * (3 - 2 * t);

/** Biquad band-pass whose centre may move per sample: `centre(i / n)` in Hz. */
function bandpass(x, centre, q) {
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const w = (2 * Math.PI * centre(i / x.length)) / SAMPLE_RATE;
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const out = (alpha * x[i] - alpha * x2 - -2 * Math.cos(w) * y1 - (1 - alpha) * y2) / a0;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = out;
    y[i] = out;
  }
  return y;
}

function lowpass(x, hz) {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / SAMPLE_RATE);
  const y = new Float32Array(x.length);
  let s = 0;
  for (let i = 0; i < x.length; i++) y[i] = s += k * (x[i] - s);
  return y;
}

const highpass = (x, hz) => {
  const low = lowpass(x, hz);
  return x.map((v, i) => v - low[i]);
};

function shape(x, envelope) {
  return x.map((v, i) => v * envelope(i / x.length, i / SAMPLE_RATE));
}

/** Rises over `attack` seconds, decays exponentially with time constant `decay`. */
const pluck = (attack, decay) => (_p, t) => smooth(Math.min(1, t / attack)) * Math.exp(-t / decay);
const hump =
  (rise = 0.4, peak = 1) =>
  (p) =>
    peak *
    Math.sin(
      Math.PI *
        Math.min(
          1,
          Math.max(0, p < rise ? (p / rise) * 0.5 : 0.5 + ((p - rise) / (1 - rise)) * 0.5),
        ),
    ) **
      2;

function sine(seconds, frequency, partials = [[1, 1]]) {
  const x = samples(seconds);
  for (let i = 0; i < x.length; i++) {
    const t = i / SAMPLE_RATE;
    let v = 0;
    for (const [ratio, gain] of partials)
      v += gain * Math.sin(2 * Math.PI * frequency(t) * ratio * t);
    x[i] = v;
  }
  return x;
}

function fadeEdges(x, ms = 6) {
  const n = Math.round((ms / 1000) * SAMPLE_RATE);
  for (let i = 0; i < n && i < x.length; i++) {
    const g = i / n;
    x[i] *= g;
    x[x.length - 1 - i] *= g;
  }
  return x;
}

/** A loop: the tail crossfades into the head so the seam has no click. */
function loopable(x, overlapSeconds) {
  const n = Math.round(overlapSeconds * SAMPLE_RATE);
  const out = x.slice(0, x.length - n);
  for (let i = 0; i < n; i++) {
    const g = i / n;
    out[i] = out[i] * g + x[out.length + i] * (1 - g);
  }
  return out;
}

const RECIPES = {
  // Finger over the drop area: a low, short hum that swells (jsfxr class "powerup", softened).
  magnet: () =>
    fadeEdges(
      shape(
        sine(0.22, (t) => 190 + 260 * t, [
          [1, 1],
          [2, 0.25],
        ]),
        pluck(0.05, 0.1),
      ),
    ),

  // Hub camera into the window: air rushing forward, a low glide under it.
  zoom: () => {
    const random = rng(11);
    const air = bandpass(white(samples(0.55).length, random), (p) => 300 + 1000 * smooth(p), 1.1);
    const body = sine(0.55, (t) => 140 + 120 * t);
    const mixed = air.map((v, i) => v * 1.6 + body[i] * 0.22);
    return fadeEdges(shape(mixed, hump(0.55)), 12);
  },

  // The result curtain wiping across: broad fabric swish, up and back down. Same length as the wipe.
  curtain: () => {
    const random = rng(23);
    const n = samples(1.4).length;
    const air = bandpass(white(n, random), (p) => 200 + 520 * Math.sin(Math.PI * p), 0.7);
    return fadeEdges(shape(air, hump(0.5)), 20);
  },

  // Wiping a stain: soft brushed noise with slow grain. One second, loops without a seam.
  scrub: () => {
    const random = rng(37);
    const n = samples(1.25).length;
    const noise = lowpass(lowpass(highpass(white(n, random), 120), 650), 900);
    const grain = lowpass(white(n, random), 9);
    const gmax = Math.max(...grain.map(Math.abs)) || 1;
    return loopable(
      noise.map((v, i) => v * (0.55 + 0.45 * (grain[i] / gmax))),
      0.25,
    );
  },

  // Paper balled up: dry crackles that thin out. Two takes.
  ...Object.fromEntries(
    [1, 2].map((take) => [
      `crumple-${take}`,
      () => {
        const random = rng(50 + take);
        const x = samples(0.42);
        const crackles = 16 + Math.floor(random() * 6);
        for (let c = 0; c < crackles; c++) {
          const at = Math.floor(Math.pow(random(), 1.6) * (x.length - 400));
          const length = 40 + Math.floor(random() * 160);
          const gain = (0.35 + random() * 0.65) * (1 - at / x.length);
          for (let i = 0; i < length; i++)
            x[at + i] += (random() * 2 - 1) * gain * Math.exp(-i / (length / 4));
        }
        return fadeEdges(lowpass(lowpass(highpass(x, 800), 3200), 4200), 4);
      },
    ]),
  ),

  // A surface changing its pattern: a short swish. Two takes, the second a bit higher.
  ...Object.fromEntries(
    [1, 2].map((take) => [
      `pattern-${take}`,
      () => {
        const random = rng(70 + take);
        const n = samples(0.24).length;
        const air = bandpass(
          white(n, random),
          (p) => (take === 1 ? 450 : 600) + 900 * smooth(p),
          1.4,
        );
        return fadeEdges(shape(air, hump(0.4)), 8);
      },
    ]),
  ),

  // One coin tick of the payout: a small bright bell. The scene raises the pitch tick by tick.
  tick: () =>
    fadeEdges(
      shape(
        sine(0.16, () => 1760, [
          [1, 1],
          [2.76, 0.28],
        ]),
        pluck(0.002, 0.035),
      ),
      2,
    ),

  // One star: a bell on G5; the scene steps it up for the second and third star.
  'star-note': () =>
    fadeEdges(
      shape(
        sine(0.7, () => 784, [
          [1, 1],
          [2, 0.35],
          [3.01, 0.12],
          [4.2, 0.05],
        ]),
        pluck(0.004, 0.16),
      ),
      3,
    ),

  // "Done" became active: a soft two-partial ping.
  ping: () =>
    fadeEdges(
      shape(
        sine(0.32, () => 988, [
          [1, 1],
          [2, 0.18],
        ]),
        pluck(0.006, 0.07),
      ),
      3,
    ),
};

function normalised(x) {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const gain = peak > 0 ? PEAK / peak : 1;
  return x.map((v) => v * gain);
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

mkdirSync(OUT_DIR, { recursive: true });
for (const [name, make] of Object.entries(RECIPES)) {
  const wav = join(OUT_DIR, `${name}.wav`);
  const ogg = join(OUT_DIR, `${name}.ogg`);
  writeFileSync(wav, wavOf(normalised(make())));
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
  console.log(`generated ${ogg}`);
}
