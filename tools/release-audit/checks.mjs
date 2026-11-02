// Shared checks of the release audit: the frame on the page, the sound, the sides of the frame.
import sharp from 'sharp';
import { sleep, tap } from '../feel-audit/browser.mjs';
import { loudness } from './harness.mjs';

/** Below this RMS the speakers are silent; above SOUND they play (music alone is about 0.02). */
export const SILENCE = 1e-4;
export const SOUND = 2e-3;
/** The field may be at most twice as long as it is wide (1.4.2.2). */
const MAX_RATIO = 2;

/** One result line of the report: matrix item, what was checked, what came out. */
export function row(item, check, ok, result) {
  return { item, check, ok: Boolean(ok), result };
}

/** Where the canvas is on the page and whether the page scrolls. */
export function frame(game) {
  return game.page.evaluate(() => {
    const canvas = window.__audit.game.canvas;
    const r = canvas.getBoundingClientRect();
    const doc = document.documentElement;
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      x: r.left,
      y: r.top,
      w: r.width,
      h: r.height,
      bufferRatio: canvas.width / canvas.height,
      scrollW: Math.max(doc.scrollWidth, document.body.scrollWidth),
      scrollH: Math.max(doc.scrollHeight, document.body.scrollHeight),
    };
  });
}

/**
 * The frame on a page of this size: not distorted, not longer than 1:2, inside the page and up to
 * its edge on one side (1.4.1.1, 1.4.1.3, 1.4.2.1–3, 1.5.1), no scroll bars (1.5.2).
 */
export function frameProblems(f) {
  const problems = [];
  const shown = f.w / f.h;
  if (Math.abs(shown / f.bufferRatio - 1) > 0.01)
    problems.push(`distorted: shown ${shown.toFixed(3)}, drawn ${f.bufferRatio.toFixed(3)}`);
  const long = Math.max(f.w, f.h) / Math.min(f.w, f.h);
  if (long > MAX_RATIO) problems.push(`field 1:${long.toFixed(2)}, wider than 1:2`);
  if (f.x < -0.5 || f.y < -0.5 || f.x + f.w > f.vw + 0.5 || f.y + f.h > f.vh + 0.5)
    problems.push('the field goes past the page');
  if (Math.abs(f.w - f.vw) > 1 && Math.abs(f.h - f.vh) > 1)
    problems.push('the field reaches no edge of the page');
  if (f.scrollW > f.vw || f.scrollH > f.vh)
    problems.push(`page scrolls (${f.scrollW}×${f.scrollH} in ${f.vw}×${f.vh})`);
  return problems;
}

export const describeFrame = (f) =>
  `кадр ${Math.round(f.w)}×${Math.round(f.h)} в ${f.vw}×${f.vh} (1:${(Math.max(f.w, f.h) / Math.min(f.w, f.h)).toFixed(2)})`;

/** A real tap on a point of the 360 × 640 base (the game's own coordinates). */
export async function tapBase(game, x, y) {
  const f = await frame(game);
  const k = f.w / 360;
  await tap(game, f.x + x * k, f.y + y * k);
}

/** Waits for the sound to come back after something silenced it; returns the level heard. */
export async function waitSound(game, ms = 4000) {
  let level = 0;
  for (let waited = 0; waited < ms && level < SOUND; waited += 600) {
    level = await loudness(game, 600);
  }
  return level;
}

/** Waits until the latest ad of the mock is on screen (opened, not closed). */
export async function waitAdOpen(game, kind, ms = 8000) {
  await game.page.waitForFunction(
    (k) => {
      const ad = window.__audit.bridge.ads.filter((a) => a.kind === k).at(-1);
      return ad && ad.openedAt !== null && ad.closedAt === null;
    },
    kind,
    { timeout: ms },
  );
  await sleep(250);
}

export async function waitAdClosed(game, kind, ms = 8000) {
  await game.page.waitForFunction(
    (k) => {
      const ad = window.__audit.bridge.ads.filter((a) => a.kind === k).at(-1);
      return ad && ad.closedAt !== null;
    },
    kind,
    { timeout: ms },
  );
}

/**
 * The sides of the frame on a wide page (YouTube Playables: no black and no blurred side bars).
 * Rows down the page: the strip next to the frame must not be black, must be flat across (a fill,
 * not a blurred picture) and must continue the colour at the frame's edge on most rows.
 */
export async function sideProblems(png, f) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x, y) => {
    const i = (Math.round(y) * info.width + Math.round(x)) * 3;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const diff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const problems = [];
  const sides = [
    { name: 'left', near: f.x - 3, far: 2, edge: f.x + 2, width: f.x },
    {
      name: 'right',
      near: f.x + f.w + 2,
      far: f.vw - 3,
      edge: f.x + f.w - 3,
      width: f.vw - f.x - f.w,
    },
  ];
  const stats = [];
  for (const side of sides) {
    if (side.width < 8) {
      stats.push(`${side.name}: нет боковины`);
      continue;
    }
    let black = 0;
    let uneven = 0;
    let continued = 0;
    let rows = 0;
    for (let y = 4; y < f.vh - 4; y += 16) {
      rows++;
      const near = at(side.near, y);
      if (luma(near) < 24) black++;
      if (diff(near, at(side.far, y)) > 6) uneven++;
      if (diff(near, at(side.edge, y)) <= 40) continued++;
    }
    const share = continued / rows;
    stats.push(
      `${side.name}: ${rows} строк, чёрных ${black}, неровных ${uneven}, продолжают край ${(share * 100).toFixed(0)}%`,
    );
    if (black > 0) problems.push(`${side.name}: ${black} black rows`);
    if (uneven > 0) problems.push(`${side.name}: ${uneven} rows not flat (a picture, not a fill)`);
    if (share < 0.6) problems.push(`${side.name}: continues the frame on ${share * 100}% of rows`);
  }
  return { problems, stats };
}

/**
 * A tap that is checked: tapped again until `done()` says it took effect. A slow machine (software
 * WebGL in headless Chromium, other work on it) can stretch a 40 ms tap past the game's limit for a
 * tap (TAP_MAX_MS in ui-kit.ts, measured in frames), and the game rightly ignores it.
 */
export async function tapUntil(doTap, done, what, { tries = 4, waitMs = 2500 } = {}) {
  for (let attempt = 1; attempt <= tries; attempt++) {
    await doTap();
    for (let waited = 0; waited < waitMs; waited += 250) {
      await sleep(250);
      if (await done()) return attempt;
    }
  }
  throw new Error(`${what}: no effect after ${tries} taps`);
}
