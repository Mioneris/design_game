// Measures the soft sounds of 12.12 against the criteria of the brief: `npm run check-audio`.
// Reads the bank (src/content/sounds.json), decodes the Ogg sources with ffmpeg and checks
//   music: 60-90 s, centroid < 2 kHz, peak <= -6 dBFS, peak-to-rms in 50 ms windows <= 12 dB,
//          a seam without a jump, quieter than the placement sounds as played;
//   place.*: 120-250 ms, attack >= 8 ms, centroid < 1.5 kHz, almost nothing above 4 kHz,
//          no ringing peak above 1 kHz, pitch spread 5% (85 cents), quieter than parcelThud.
// Prints the table "sound, centroid, duration, peak" (for the report); exits 1 on a miss.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const { path: FFMPEG } = createRequire(import.meta.url)('@ffmpeg-installer/ffmpeg');
const SAMPLE_RATE = 44100;
const db = (v) => 20 * Math.log10(Math.max(v, 1e-9));

function decode(file) {
  const run = spawnSync(
    FFMPEG,
    ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 'f32le', '-'],
    { maxBuffer: 1 << 29 },
  );
  if (run.status !== 0) throw new Error(`ffmpeg failed on ${file}: ${run.stderr}`);
  const bytes = run.stdout;
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
}

/** In-place radix-2 FFT. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(angle * k);
        const wi = Math.sin(angle * k);
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

/** Mean power spectrum (Hann frames of `size`, hop `size / 2`), bins 0..size/2. */
function spectrum(x, size) {
  const power = new Float64Array(size / 2 + 1);
  const window = Float64Array.from(
    { length: size },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size),
  );
  let frames = 0;
  for (let start = 0; start === 0 || start + size <= x.length; start += size / 2) {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let i = 0; i < size && start + i < x.length; i++) re[i] = x[start + i] * window[i];
    fft(re, im);
    for (let k = 0; k <= size / 2; k++) power[k] += re[k] * re[k] + im[k] * im[k];
    frames++;
  }
  return power.map((p) => p / frames);
}

const centroidOf = (power, size) => {
  let weighted = 0;
  let total = 0;
  power.forEach((p, k) => {
    weighted += ((k * SAMPLE_RATE) / size) * p;
    total += p;
  });
  return weighted / total;
};

const peakOf = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rmsOf = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

/** Largest (peak - rms), in dB, over 50 ms windows that are not silent. */
function crestIn50ms(x) {
  const size = Math.round(0.05 * SAMPLE_RATE);
  let worst = 0;
  for (let start = 0; start + size <= x.length; start += size) {
    const part = x.subarray(start, start + size);
    const rms = rmsOf(part);
    if (db(rms) < -60) continue;
    worst = Math.max(worst, db(peakOf(part)) - db(rms));
  }
  return worst;
}

/** The seam of a loop: the jump from the last sample to the first against the usual step. */
function seam(x) {
  const steps = [];
  for (let i = 1; i < x.length; i++) steps.push(Math.abs(x[i] - x[i - 1]));
  steps.sort((a, b) => a - b);
  const usual = steps[Math.floor(steps.length * 0.999)];
  return { jump: Math.abs(x[0] - x[x.length - 1]), usual };
}

/** Seconds from the start to the last moment the 5 ms envelope is within 40 dB of the peak. */
function effectiveSeconds(x) {
  const size = Math.round(0.005 * SAMPLE_RATE);
  const peak = peakOf(x);
  let last = 0;
  for (let start = 0; start + size <= x.length; start += size) {
    if (peakOf(x.subarray(start, start + size)) > peak * 0.01) last = start + size;
  }
  return last / SAMPLE_RATE;
}

/** Seconds until the 1.5 ms envelope first reaches 90% of the peak. */
function attackSeconds(x) {
  const size = Math.round(0.0015 * SAMPLE_RATE);
  const peak = peakOf(x);
  for (let start = 0; start + size <= x.length; start += size) {
    if (peakOf(x.subarray(start, start + size)) >= peak * 0.9) return start / SAMPLE_RATE;
  }
  return 0;
}

/** Share of energy above `hz`. */
function shareAbove(power, size, hz) {
  const cut = Math.round((hz * size) / SAMPLE_RATE);
  let high = 0;
  let total = 0;
  power.forEach((p, k) => {
    total += p;
    if (k >= cut) high += p;
  });
  return high / total;
}

/** Strongest narrow peak above 1 kHz over the average of its half octave around, in dB. */
function ringing(power, size) {
  const binHz = SAMPLE_RATE / size;
  const smoothed = power.map((_, k) => {
    let sum = 0;
    for (let j = Math.max(0, k - 2); j <= Math.min(power.length - 1, k + 2); j++) sum += power[j];
    return sum / 5;
  });
  const top = Math.max(...smoothed);
  let worst = 0;
  for (let k = Math.round(1000 / binHz); k < power.length; k++) {
    if (smoothed[k] < top * 1e-4) continue; // more than 40 dB under the strongest: not heard
    const lo = Math.max(0, Math.round(k / 2 ** 0.5));
    const hi = Math.min(power.length - 1, Math.round(k * 2 ** 0.5));
    let sum = 0;
    for (let j = lo; j <= hi; j++) sum += power[j];
    worst = Math.max(worst, 10 * Math.log10(smoothed[k] / (sum / (hi - lo + 1))));
  }
  return worst;
}

const bank = JSON.parse(readFileSync(join('src', 'content', 'sounds.json'), 'utf8'));
const sourceOf = (url) => join('audio', 'src', url.replace(/^audio\//, ''));
const failures = [];
const rows = [];
const check = (name, ok, text) => {
  if (!ok) failures.push(`${name}: ${text}`);
};

const effectiveRms = (key, rmsDb) => rmsDb + db(bank.sounds[key].volume);

// Music.
const musicSpec = bank.sounds.music;
const [musicOgg] = musicSpec.variants[0];
// The decoder adds a little silence after the end: the loop is the first `loopSeconds`.
const music = decode(sourceOf(musicOgg)).subarray(
  0,
  Math.round(musicSpec.loopSeconds * SAMPLE_RATE),
);
{
  const size = 4096;
  const power = spectrum(music, size);
  const centroid = centroidOf(power, size);
  const seconds = music.length / SAMPLE_RATE;
  const peak = db(peakOf(music));
  const crest = crestIn50ms(music);
  const { jump, usual } = seam(music);
  check('music', seconds >= 60 && seconds <= 90, `duration ${seconds.toFixed(1)} s`);
  check('music', seconds >= 60, 'loopSeconds out of range');
  check('music', centroid < 2000, `centroid ${centroid.toFixed(0)} Hz`);
  check('music', peak <= -6, `peak ${peak.toFixed(1)} dB`);
  check('music', crest <= 12, `peak - rms in 50 ms ${crest.toFixed(1)} dB`);
  check('music', jump <= usual, `seam jump ${jump.toFixed(4)} > usual step ${usual.toFixed(4)}`);
  rows.push({
    name: 'music',
    centroid,
    seconds,
    peak,
    extra: `crest ${crest.toFixed(1)} dB, seam ${jump.toFixed(4)} (step ${usual.toFixed(4)})`,
  });
}
const musicLevel = effectiveRms('music', db(rmsOf(music)));

// Placement sounds.
const placeKeys = Object.keys(bank.sounds).filter((k) => k.startsWith('place.'));
const thud = effectiveRms(
  'parcelThud',
  db(rmsOf(decode(sourceOf(bank.sounds.parcelThud.variants[0][0])))),
);
const levels = {};
for (const key of placeKeys) {
  const spec = bank.sounds[key];
  check(key, spec.variants.length === 3, `${spec.variants.length} variants, not 3`);
  check(key, spec.pitchSpread === 85, `pitchSpread ${spec.pitchSpread}, not 85 (5%)`);
  for (const [ogg] of spec.variants) {
    const x = decode(sourceOf(ogg));
    const size = 8192;
    const padded = new Float32Array(size);
    padded.set(x.subarray(0, size));
    const power = spectrum(padded, size);
    const centroid = centroidOf(power, size);
    const length = x.length / SAMPLE_RATE;
    const seconds = effectiveSeconds(x);
    const attack = attackSeconds(x);
    const high = shareAbove(power, size, 4000);
    const ring = ringing(power, size);
    const peak = db(peakOf(x));
    const name = ogg.replace(/^audio\/generated\//, '').replace('.ogg', '');
    check(
      name,
      length <= 0.26 && seconds >= 0.12 && seconds <= 0.25,
      `length ${length.toFixed(3)} / effective ${seconds.toFixed(3)} s`,
    );
    check(name, attack >= 0.008, `attack ${(attack * 1000).toFixed(1)} ms`);
    check(name, centroid < 1500, `centroid ${centroid.toFixed(0)} Hz`);
    check(name, high < 0.01, `${(high * 100).toFixed(2)}% above 4 kHz`);
    check(name, ring <= 12, `ringing peak ${ring.toFixed(1)} dB over its octave`);
    rows.push({
      name,
      centroid,
      seconds,
      peak,
      extra: `attack ${(attack * 1000).toFixed(0)} ms, >4k ${(high * 100).toFixed(2)}%, ring ${ring.toFixed(1)} dB`,
    });
    levels[key] = Math.max(levels[key] ?? -99, effectiveRms(key, db(rmsOf(x))));
  }
}
for (const [key, level] of Object.entries(levels)) {
  check(key, level < thud, `as played ${level.toFixed(1)} dB, parcelThud ${thud.toFixed(1)} dB`);
  check(
    'music',
    musicLevel < level,
    `music ${musicLevel.toFixed(1)} dB is not under ${key} ${level.toFixed(1)} dB`,
  );
}

console.log('| sound | centroid, Hz | duration, s | peak, dBFS | other |');
console.log('| --- | --- | --- | --- | --- |');
for (const r of rows) {
  console.log(
    `| ${r.name} | ${r.centroid.toFixed(0)} | ${r.seconds.toFixed(3)} | ${r.peak.toFixed(1)} | ${r.extra} |`,
  );
}
console.log(
  `\nas played (rms x volume), dBFS: music ${musicLevel.toFixed(1)}, parcelThud ${thud.toFixed(1)}`,
);
for (const [key, level] of Object.entries(levels)) console.log(`  ${key} ${level.toFixed(1)}`);

if (failures.length > 0) {
  console.error(`\ncheck-audio: ${failures.length} miss(es)`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log('\ncheck-audio: ok');
