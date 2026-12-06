// Shared checks of the release audit: the frame on the page, the sound, the sides of the frame.
import sharp from 'sharp';
import { sleep, tap } from '../feel-audit/browser.mjs';
import { loudness } from './harness.mjs';

/** Below this RMS the speakers are silent; above SOUND they play (music alone is about 0.02). */
export const SILENCE = 1e-4;
export const SOUND = 2e-3;
/** The frame may be at most twice as long as it is wide (Р0 1.4.2.2). */
const MAX_RATIO = 2;

/** One result line of the report: matrix item, what was checked, what came out. */
export function row(item, check, ok, result) {
  return { item, check, ok: Boolean(ok), result };
}

/** The logical frame (base units) when the canvas does not say: the portrait 360 × 640 (Р8b: the
 * landscape hub's is 800 × 450, `data-base` of the canvas). */
const PORTRAIT_BASE = { w: 360, h: 640 };

/**
 * Where the canvas and the game's frame are on the page, and whether the page scrolls. Since Р8a
 * the canvas covers the whole page and the frame (the 360 × 640 base) is in its middle; the game
 * writes the frame's place, CSS px, on the canvas (`data-frame`, `frame-camera.ts`). `x, y, w, h`
 * are the frame's, so a point of the base maps to the page as before.
 */
export function frame(game) {
  return game.page.evaluate(() => {
    const canvas = window.__audit.game.canvas;
    const r = canvas.getBoundingClientRect();
    const doc = document.documentElement;
    const [fx, fy, fw, fh] = (canvas.dataset.frame ?? '').split(',').map(Number);
    const [bw, bh] = (canvas.dataset.base ?? '').split(',').map(Number);
    const known = Number.isFinite(fw) && fw > 0;
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      canvas: { x: r.left, y: r.top, w: r.width, h: r.height },
      x: known ? r.left + fx : r.left,
      y: known ? r.top + fy : r.top,
      w: known ? fw : r.width,
      h: known ? fh : r.height,
      mode: canvas.dataset.mode ?? null,
      base: Number.isFinite(bw) && bw > 0 ? { w: bw, h: bh } : null,
      bufferRatio: canvas.width / canvas.height,
      scrollW: Math.max(doc.scrollWidth, document.body.scrollWidth),
      scrollH: Math.max(doc.scrollHeight, document.body.scrollHeight),
    };
  });
}

/**
 * The page of this size (1.4.1.1, 1.4.1.3, 1.6.1, 1.5.1–2, YouTube «боковины»): the canvas covers
 * all of it and is not distorted; the frame is whole, undistorted, centred and reaches an edge;
 * nothing scrolls.
 */
export function frameProblems(f) {
  const problems = [];
  const c = f.canvas;
  if (
    Math.abs(c.x) > 0.5 ||
    Math.abs(c.y) > 0.5 ||
    Math.abs(c.w - f.vw) > 1 ||
    Math.abs(c.h - f.vh) > 1
  )
    problems.push(
      `canvas ${Math.round(c.w)}×${Math.round(c.h)} at ${Math.round(c.x)},${Math.round(c.y)} does not cover the page`,
    );
  if (Math.abs(c.w / c.h / f.bufferRatio - 1) > 0.01)
    problems.push(
      `canvas distorted: shown ${(c.w / c.h).toFixed(3)}, drawn ${f.bufferRatio.toFixed(3)}`,
    );
  const base = f.base ?? PORTRAIT_BASE;
  const ratio = base.w / base.h;
  if (Math.abs(f.w / f.h / ratio - 1) > 0.01)
    problems.push(`frame distorted: ${(f.w / f.h).toFixed(3)} instead of ${ratio.toFixed(3)}`);
  const long = Math.max(f.w, f.h) / Math.min(f.w, f.h);
  if (long > MAX_RATIO) problems.push(`frame 1:${long.toFixed(2)}, longer than 1:2`);
  if (f.x < -0.5 || f.y < -0.5 || f.x + f.w > f.vw + 0.5 || f.y + f.h > f.vh + 0.5)
    problems.push('the frame goes past the page');
  if (Math.abs(f.x - (f.vw - f.w) / 2) > 1 || Math.abs(f.y - (f.vh - f.h) / 2) > 1)
    problems.push('the frame is not centred');
  if (Math.abs(f.w - f.vw) > 1 && Math.abs(f.h - f.vh) > 1)
    problems.push('the frame reaches no edge of the page');
  if (f.scrollW > f.vw || f.scrollH > f.vh)
    problems.push(`page scrolls (${f.scrollW}×${f.scrollH} in ${f.vw}×${f.vh})`);
  return problems;
}

export const describeFrame = (f) =>
  `холст ${Math.round(f.canvas.w)}×${Math.round(f.canvas.h)}, кадр ${Math.round(f.w)}×${Math.round(f.h)} в ${f.vw}×${f.vh}${f.mode ? ` (${f.mode})` : ''}`;

/** A real tap on a point of the base frame (the game's own coordinates; Р8b: 360 × 640 or 800 × 450). */
export async function tapBase(game, x, y) {
  const f = await frame(game);
  const k = f.w / (f.base ?? PORTRAIT_BASE).w;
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
 * Past the frame on the page (Р8a, YouTube Playables: no black and no blurred side bars). The canvas
 * draws the scene's backdrop out to the page's edges, so every band past the frame (the sides of a
 * wide page, the top and bottom of a tall one) is checked along its outer edge and next to the
 * frame: no black and no white edge (a gap where the canvas does not reach), and the band next to
 * the frame continues the colour at the frame's edge on most lines.
 */
export async function beyondProblems(png, f) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const k = info.width / f.vw;
  const at = (x, y) => {
    const px = Math.min(info.width - 1, Math.max(0, Math.round(x * k)));
    const py = Math.min(info.height - 1, Math.max(0, Math.round(y * k)));
    const i = (py * info.width + px) * 3;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const white = ([r, g, b]) => r > 245 && g > 245 && b > 245;
  const diff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const problems = [];
  const stats = [];
  // Each band: its size, and for a step along it the outer point, the point next to the frame and
  // the point on the frame's edge.
  const across = (len, fn) =>
    Array.from({ length: Math.floor((len - 8) / 16) }, (_, i) => fn(4 + i * 16));
  const bands = [
    {
      name: 'left',
      size: f.x,
      lines: across(f.vh, (y) => [
        [1, y],
        [f.x - 3, y],
        [f.x + 2, y],
      ]),
    },
    {
      name: 'right',
      size: f.vw - f.x - f.w,
      lines: across(f.vh, (y) => [
        [f.vw - 2, y],
        [f.x + f.w + 2, y],
        [f.x + f.w - 3, y],
      ]),
    },
    {
      name: 'top',
      size: f.y,
      lines: across(f.vw, (x) => [
        [x, 1],
        [x, f.y - 3],
        [x, f.y + 2],
      ]),
    },
    {
      name: 'bottom',
      size: f.vh - f.y - f.h,
      lines: across(f.vw, (x) => [
        [x, f.vh - 2],
        [x, f.y + f.h + 2],
        [x, f.y + f.h - 3],
      ]),
    },
  ];
  for (const band of bands) {
    if (band.size < 8) continue;
    let black = 0;
    let whiteEdge = 0;
    let continued = 0;
    for (const [outer, near, edge] of band.lines) {
      const o = at(...outer);
      if (luma(o) < 24 || luma(at(...near)) < 24) black++;
      if (white(o)) whiteEdge++;
      if (diff(at(...near), at(...edge)) <= 40) continued++;
    }
    const n = band.lines.length;
    const share = continued / n;
    stats.push(
      `${band.name} ${Math.round(band.size)} px: ${n} линий, чёрных ${black}, белый край ${whiteEdge}, продолжают кадр ${(share * 100).toFixed(0)}%`,
    );
    if (black > 0) problems.push(`${band.name}: ${black} black lines`);
    // A white cloud may touch the edge; a white band along it is a gap.
    if (whiteEdge > n * 0.25)
      problems.push(`${band.name}: white edge on ${whiteEdge} of ${n} lines`);
    if (share < 0.6)
      problems.push(`${band.name}: continues the frame on ${(share * 100).toFixed(0)}% of lines`);
  }
  if (!stats.length) stats.push('кадр на всю страницу, за кадром ничего нет');
  return { problems, stats };
}

/**
 * Taps past the frame reach nothing (Р8a: interactive only inside the frame): a grid of page
 * points outside the frame, hit-tested by each active scene's input as a real press would be.
 */
export function hitsOutsideFrame(game, f) {
  const points = [];
  for (let i = 0; i <= 8; i++) {
    for (let j = 0; j <= 8; j++) {
      const x = 2 + ((f.vw - 4) * i) / 8;
      const y = 2 + ((f.vh - 4) * j) / 8;
      const inside = x >= f.x - 1 && x <= f.x + f.w + 1 && y >= f.y - 1 && y <= f.y + f.h + 1;
      if (!inside) points.push([x, y]);
    }
  }
  return game.page.evaluate((pts) => {
    const g = window.__audit.game;
    const r = g.canvas.getBoundingClientRect();
    const kx = g.canvas.width / r.width;
    const ky = g.canvas.height / r.height;
    const hits = [];
    for (const [x, y] of pts) {
      for (const scene of g.scene.scenes) {
        if (!scene.sys.isActive()) continue;
        const pointer = scene.input.activePointer;
        const saved = [pointer.x, pointer.y];
        pointer.x = (x - r.left) * kx;
        pointer.y = (y - r.top) * ky;
        const found = scene.input.hitTestPointer(pointer);
        pointer.x = saved[0];
        pointer.y = saved[1];
        for (const o of found)
          hits.push(`${scene.sys.settings.key}:${o.type}@${Math.round(x)},${Math.round(y)}`);
      }
    }
    return { points: pts.length, hits };
  }, points);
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
