// Synthesises the sounds that no CC0 pack has in the right softness: magnet, zoom, curtain, brush
// loop, paper crumple, coin tick, star note, ready ping, and (12.12) the soft placement sounds. The output is committed in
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

  // Parcels (Ф11b). Tape pulled off a box: a ripping run of teeth that slows down.
  'tape-rip': () => {
    const random = rng(81);
    const n = samples(0.4).length;
    const air = bandpass(white(n, random), (p) => 3200 - 1500 * p, 0.8);
    return fadeEdges(
      shape(
        air,
        (p, t) =>
          (0.5 + 0.5 * Math.abs(Math.sin(2 * Math.PI * (60 - 25 * p) * t))) *
          Math.sin(Math.PI * Math.min(1, p * 1.15)) ** 0.6,
      ),
      6,
    );
  },

  // The flaps of a cardboard box coming up: a dull thump and a dry rustle.
  'box-open': () => {
    const random = rng(83);
    const thump = shape(
      sine(0.32, (t) => 140 - 50 * Math.min(1, t / 0.12), [
        [1, 1],
        [2, 0.18],
      ]),
      pluck(0.003, 0.07),
    );
    const rustle = shape(
      bandpass(white(thump.length, random), () => 1100, 0.9),
      pluck(0.004, 0.09),
    );
    return fadeEdges(
      thump.map((v, i) => v * 0.9 + rustle[i] * 0.7),
      5,
    );
  },

  // The boards of a crate coming loose and falling flat (12.11b): three dull wooden knocks and a
  // dry rustle of the lid sliding off. About 0.45 s, like the opening.
  'crate-open': () => {
    const random = rng(85);
    const out = samples(0.45);
    [
      [0, 190, 0.9],
      [0.09, 150, 0.8],
      [0.19, 120, 1],
    ].forEach(([at, f0, gain]) => {
      const start = Math.round(at * SAMPLE_RATE);
      const knock = shape(
        sine(0.2, (t) => f0 * (1 - 0.35 * Math.min(1, t / 0.05)), [
          [1, 1],
          [2.4, 0.3],
        ]),
        pluck(0.002, 0.045),
      );
      const clack = shape(
        bandpass(white(knock.length, random), () => 850, 1.1),
        pluck(0.001, 0.02),
      );
      for (let i = 0; i < knock.length && start + i < out.length; i++)
        out[start + i] += (knock[i] * 0.9 + clack[i] * 0.8) * gain;
    });
    const slide = shape(
      bandpass(white(out.length, random), (p) => 1500 - 700 * p, 0.7),
      (p) => (p > 0.45 ? Math.sin(Math.PI * ((p - 0.45) / 0.55)) ** 1.5 * 0.25 : 0),
    );
    return fadeEdges(
      out.map((v, i) => v + slide[i]),
      5,
    );
  },

  // A bubble popping: a click and a short falling note. Three takes, higher and lower.
  ...Object.fromEntries(
    [1, 2, 3].map((take) => [
      `bubble-pop-${take}`,
      () => {
        const random = rng(90 + take);
        const f0 = [900, 1150, 1400][take - 1];
        const note = shape(
          sine(0.14, (t) => f0 * (1 - 0.5 * Math.min(1, t / 0.06))),
          pluck(0.001, 0.02),
        );
        const click = shape(highpass(white(note.length, random), 1800), pluck(0.0005, 0.008));
        return fadeEdges(
          note.map((v, i) => v * 0.8 + click[i] * 0.9),
          2,
        );
      },
    ]),
  ),

  // A parcel falling: a whistle that drops, and air. As long as the fall (0.7 s).
  'parcel-fall': () => {
    const random = rng(95);
    const whistle = sine(0.7, (t) => 1500 - 1000 * (t / 0.7) ** 0.8, [
      [1, 1],
      [2, 0.15],
    ]);
    const air = bandpass(white(whistle.length, random), (p) => 900 - 400 * p, 0.9);
    return fadeEdges(
      shape(
        whistle.map((v, i) => v * 0.5 + air[i] * 0.5),
        hump(0.85),
      ),
      10,
    );
  },

  // The impact: a low thud with a pinch of floor noise.
  'parcel-thud': () => {
    const random = rng(97);
    const body = shape(
      sine(0.35, (t) => 110 - 60 * Math.min(1, t / 0.2), [
        [1, 1],
        [2, 0.2],
      ]),
      pluck(0.002, 0.09),
    );
    const floor = shape(lowpass(white(body.length, random), 600), pluck(0.001, 0.04));
    return fadeEdges(
      body.map((v, i) => v + floor[i] * 0.5),
      4,
    );
  },

  // The thing rides into the catalog: a swish, then a small bell.
  stowed: () => {
    const random = rng(99);
    const out = samples(0.7);
    const swishLength = Math.round(0.24 * SAMPLE_RATE);
    const swish = shape(
      bandpass(white(swishLength, random), (p) => 400 + 1200 * smooth(p), 1.1),
      hump(0.6),
    );
    swish.forEach((v, i) => (out[i] += v));
    const ding = shape(
      sine(0.46, () => 1320, [
        [1, 1],
        [2.76, 0.28],
      ]),
      pluck(0.003, 0.12),
    );
    const start = Math.round(0.2 * SAMPLE_RATE);
    ding.forEach((v, i) => (out[start + i] += v * 0.8));
    return fadeEdges(out, 5);
  },

  // A golden parcel of an ad's gift opens (Ф11c): a rising run of bright bells over a sparkle.
  'gift-open': () => {
    const random = rng(101);
    const out = samples(1.1);
    [1047, 1319, 1568, 2093, 2637].forEach((hz, i) => {
      const bell = shape(
        sine(0.7, () => hz, [
          [1, 1],
          [2.76, 0.22],
        ]),
        pluck(0.003, 0.14),
      );
      const start = Math.round(i * 0.075 * SAMPLE_RATE);
      bell.forEach((v, j) => (out[start + j] += v * (0.6 + 0.08 * i)));
    });
    const dust = shape(highpass(white(out.length, random), 5200), (p) => 0.22 * hump(0.2)(p));
    dust.forEach((v, i) => (out[i] += v));
    return fadeEdges(out, 6);
  },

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

// Soft placement sounds (12.12): three takes per class, a short warm "thud", "puff" or cloth.
// 120-250 ms, attacks of 10 ms and longer, everything above ~1.2 kHz filtered away, so no clicks
// and no ringing. `node tools/check-audio.mjs` measures them. Takes differ in pitch and in noise.
function placeRecipes() {
  const out = {};
  const lows = (x, hz) => lowpass(lowpass(x, hz), hz);
  const classes = {
    // Upholstery: a dull "puff" of low noise over a round low body.
    soft: (k, ratio) => {
      const random = rng(300 + k);
      const n = samples(0.22).length;
      const puff = shape(lows(white(n, random), 380 * ratio), pluck(0.022, 0.04));
      const body = shape(
        sine(0.22, (t) => (118 - 150 * t) * ratio),
        pluck(0.022, 0.045),
      );
      return puff.map((v, i) => v * 9 + body[i] * 0.8);
    },
    // Pots, planters: a soft wooden "tuk", a falling low tone with a little air.
    clay: (k, ratio) => {
      const random = rng(320 + k);
      const n = samples(0.2).length;
      const tone = shape(
        sine(0.2, (t) => (205 - 430 * t) * ratio, [
          [1, 1],
          [2, 0.12],
        ]),
        pluck(0.02, 0.035),
      );
      const air = shape(lows(white(n, random), 700 * ratio), pluck(0.02, 0.02));
      return tone.map((v, i) => v + air[i] * 4);
    },
    // Curtains: a swish of cloth, a slow swell and fall of low-mid noise.
    cloth: (k, ratio) => {
      const random = rng(340 + k);
      const n = samples(0.23).length;
      const swish = bandpass(white(n, random), (p) => (320 + 380 * smooth(p)) * ratio, 0.9);
      return shape(lows(swish, 900), hump(0.4));
    },
    // Lamps: a warm round "dun", two soft low sines a fifth apart.
    lamp: (k, ratio) =>
      shape(
        sine(0.23, () => 262 * ratio, [
          [1, 1],
          [1.5, 0.35],
        ]),
        pluck(0.02, 0.045),
      ),
    // Floor and walls: a soft rustle of a surface laid down, low noise with a lower body.
    pattern: (k, ratio) => {
      const random = rng(360 + k);
      const n = samples(0.23).length;
      const rustle = shape(lows(white(n, random), 520 * ratio), hump(0.3));
      const body = shape(
        sine(0.23, () => 96 * ratio),
        pluck(0.022, 0.05),
      );
      return rustle.map((v, i) => v * 7 + body[i] * 0.6);
    },
  };
  const ratios = [1, 1.09, 0.92];
  for (const [name, make] of Object.entries(classes)) {
    ratios.forEach((ratio, k) => {
      out[`place-${name}-${k + 1}`] = () => fadeEdges(make(k, ratio), 8);
    });
  }
  return out;
}
Object.assign(RECIPES, placeRecipes());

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

// `node tools/gen-sfx.mjs <name> ...` makes only those (a new ogg is not byte-identical to the old one).
const only = process.argv.slice(2);
mkdirSync(OUT_DIR, { recursive: true });
for (const [name, make] of Object.entries(RECIPES)) {
  if (only.length > 0 && !only.includes(name)) continue;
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
