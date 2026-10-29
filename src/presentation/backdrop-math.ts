/**
 * The colours around the frame (Ф12 «Фон за кадром»): the frame is 360 x 640 and the window is not,
 * so the page beside it is painted with the continuation of the scene. This is the maths of it,
 * without the page or Phaser: dominant colours of pixel strips, the blend between two looks, the filter
 * that lets a colour in only when it has stood still, and the strips the page is cut into.
 */

export type Rgb = readonly [number, number, number];

/** The colours of the frame's four edges; the side ones top to bottom in bands. */
export interface FrameEdges {
  readonly top: Rgb;
  readonly bottom: Rgb;
  readonly left: readonly Rgb[];
  readonly right: readonly Rgb[];
}

/** Bands the side columns are cut into (the strip beside the frame is a gradient of them). */
export const SIDE_BANDS = 64;

const median = (values: number[]): number => {
  values.sort((a, b) => a - b);
  const mid = values.length >> 1;
  return values.length % 2 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2;
};

/**
 * The colour most of the RGBA pixels from `from` to `to` (exclusive) have: pixels are counted in
 * buckets of 8 levels per channel and the fullest bucket's mean is the colour. A few pixels that
 * differ (a cloud, a button) do not count, and a thin outline does not tint the colour of a
 * panel, as a per-channel median of a mixture would.
 */
export function dominantRgb(rgba: ArrayLike<number>, from = 0, to = rgba.length / 4): Rgb {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = from; i < to; i++) {
    const r = rgba[i * 4]!;
    const g = rgba[i * 4 + 1]!;
    const b = rgba[i * 4 + 2]!;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.n++;
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
    } else {
      buckets.set(key, { n: 1, r, g, b });
    }
  }
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const bucket of buckets.values()) if (!best || bucket.n > best.n) best = bucket;
  if (!best) return [0, 0, 0];
  return [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)];
}

/** `rgba` is a column (or the rows of a narrow strip) of `count` pixels, top first, in `bands` parts. */
export function bandDominants(rgba: ArrayLike<number>, count: number, bands = SIDE_BANDS): Rgb[] {
  return Array.from({ length: bands }, (_, band) =>
    dominantRgb(rgba, Math.floor((band * count) / bands), Math.floor(((band + 1) * count) / bands)),
  );
}

/**
 * A median over neighbouring bands (`reach` each side), per channel: a tab or a button that crosses
 * the frame's edge for a few bands does not make a streak in the strip, a step (the horizon) stays.
 */
export function smoothBands(bands: readonly Rgb[], reach = 3): Rgb[] {
  return bands.map((_, i) => {
    const around = bands.slice(Math.max(0, i - reach), i + reach + 1);
    return [
      median(around.map((c) => c[0])),
      median(around.map((c) => c[1])),
      median(around.map((c) => c[2])),
    ] as const;
  });
}

export const lerpRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

const lerpAll = (a: readonly Rgb[], b: readonly Rgb[], t: number): Rgb[] =>
  a.map((color, i) => lerpRgb(color, b[i] ?? color, t));

export function lerpEdges(a: FrameEdges, b: FrameEdges, t: number): FrameEdges {
  return {
    top: lerpRgb(a.top, b.top, t),
    bottom: lerpRgb(a.bottom, b.bottom, t),
    left: lerpAll(a.left, b.left, t),
    right: lerpAll(a.right, b.right, t),
  };
}

const distance = (a: Rgb, b: Rgb): number =>
  Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

/** Every edge colour of `a` is within `tolerance` (per channel) of the one of `b`. */
export function edgesClose(a: FrameEdges, b: FrameEdges, tolerance: number): boolean {
  const pairs: [Rgb, Rgb][] = [
    [a.top, b.top],
    [a.bottom, b.bottom],
    ...a.left.map((c, i): [Rgb, Rgb] => [c, b.left[i] ?? c]),
    ...a.right.map((c, i): [Rgb, Rgb] => [c, b.right[i] ?? c]),
  ];
  return pairs.every(([x, y]) => distance(x, y) <= tolerance);
}

/**
 * Lets a look through only when two samples in a row agree: a fade to white, a curtain or a veil
 * changes at every sample and never gets in, so the page does not flash with them; once the
 * picture stands still the next two samples carry it over.
 */
export class StableEdges {
  private last: FrameEdges | null = null;
  private committed: FrameEdges | null = null;

  constructor(private readonly tolerance = 2) {}

  /** The look to move the page to, or null (nothing new, or not settled yet). */
  offer(edges: FrameEdges): FrameEdges | null {
    const settled = this.last !== null && edgesClose(this.last, edges, this.tolerance);
    this.last = edges;
    if (!settled) return null;
    if (this.committed && edgesClose(this.committed, edges, this.tolerance)) return null;
    this.committed = edges;
    return edges;
  }
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Strips {
  readonly top: Box;
  readonly bottom: Box;
  readonly left: Box;
  readonly right: Box;
}

/**
 * The page cut around the frame. The strips beside the frame take the full height (a wide window),
 * the ones above and below the full width (a tall one); each reaches `overlap` px under the frame,
 * so that no hairline of the page's own colour is left between them.
 */
export function layoutStrips(page: { w: number; h: number }, frame: Box, overlap = 1): Strips {
  const left = Math.max(0, frame.x);
  const top = Math.max(0, frame.y);
  const right = Math.max(0, page.w - (frame.x + frame.w));
  const bottom = Math.max(0, page.h - (frame.y + frame.h));
  return {
    top: { x: 0, y: 0, w: page.w, h: top > 0 ? top + overlap : 0 },
    bottom: {
      x: 0,
      y: page.h - bottom - (bottom > 0 ? overlap : 0),
      w: page.w,
      h: bottom > 0 ? bottom + overlap : 0,
    },
    left: { x: 0, y: 0, w: left > 0 ? left + overlap : 0, h: page.h },
    right: {
      x: page.w - right - (right > 0 ? overlap : 0),
      y: 0,
      w: right > 0 ? right + overlap : 0,
      h: page.h,
    },
  };
}

export const rgbCss = (c: Rgb): string => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

/** A top-to-bottom gradient through the bands, each band's colour in the middle of its part. */
export function bandsGradientCss(bands: readonly Rgb[]): string {
  if (bands.length === 0) return 'transparent';
  if (bands.length === 1) return rgbCss(bands[0]!);
  const stops = bands.map(
    (c, i) => `${rgbCss(c)} ${(((i + 0.5) / bands.length) * 100).toFixed(2)}%`,
  );
  return `linear-gradient(to bottom, ${stops.join(', ')})`;
}
