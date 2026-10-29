import { describe, expect, it } from 'vitest';
import {
  SIDE_BANDS,
  StableEdges,
  bandDominants,
  bandsGradientCss,
  edgesClose,
  layoutStrips,
  lerpEdges,
  lerpRgb,
  smoothBands,
  dominantRgb,
  type FrameEdges,
  type Rgb,
} from '../src/presentation/backdrop-math';

const rgba = (...colors: Rgb[]): number[] => colors.flatMap((c) => [c[0], c[1], c[2], 255]);
const edges = (top: Rgb, bottom: Rgb, side: Rgb = bottom): FrameEdges => ({
  top,
  bottom,
  left: Array.from({ length: SIDE_BANDS }, () => side),
  right: Array.from({ length: SIDE_BANDS }, () => side),
});

describe('dominantRgb', () => {
  it('ignores the few pixels that differ (a cloud, a button) and keeps the colour of the strip', () => {
    const sky: Rgb = [100, 180, 230];
    const strip = rgba(sky, sky, sky, [255, 255, 255], sky, sky, [0, 0, 0]);
    expect(dominantRgb(strip)).toEqual(sky);
  });

  it('is not tinted by a thin outline: the colour of the panel wins over a mixture', () => {
    const cream: Rgb = [255, 242, 220];
    const outline: Rgb = [126, 111, 131];
    const strip = rgba(outline, outline, cream, cream, cream, cream, cream, cream);
    expect(dominantRgb(strip)).toEqual(cream);
  });

  it('is black for an empty strip', () => {
    expect(dominantRgb([])).toEqual([0, 0, 0]);
  });
});

describe('bandDominants', () => {
  it('cuts a column into bands from the top', () => {
    const column = rgba([10, 0, 0], [10, 0, 0], [20, 0, 0], [20, 0, 0]);
    expect(bandDominants(column, 4, 2)).toEqual([
      [10, 0, 0],
      [20, 0, 0],
    ]);
  });
});

describe('lerp', () => {
  it('goes from one look to the other', () => {
    const a = edges([0, 0, 0], [100, 100, 100]);
    const b = edges([100, 200, 50], [0, 0, 0]);
    expect(lerpRgb([0, 0, 0], [100, 50, 10], 0.5)).toEqual([50, 25, 5]);
    expect(lerpEdges(a, b, 0).top).toEqual([0, 0, 0]);
    expect(lerpEdges(a, b, 1).top).toEqual([100, 200, 50]);
    expect(lerpEdges(a, b, 0.5).bottom).toEqual([50, 50, 50]);
    expect(lerpEdges(a, b, 0.5).left[3]).toEqual([50, 50, 50]);
  });
});

describe('StableEdges', () => {
  const day = edges([120, 190, 240], [134, 201, 127]);
  const white = edges([255, 255, 255], [255, 255, 255]);
  const night = edges([20, 20, 60], [30, 40, 50]);

  it('lets a look in on the second equal sample, not before', () => {
    const filter = new StableEdges();
    expect(filter.offer(day)).toBeNull();
    expect(filter.offer(day)).toEqual(day);
  });

  it('does not repeat a look it has already let in', () => {
    const filter = new StableEdges();
    filter.offer(day);
    filter.offer(day);
    expect(filter.offer(day)).toBeNull();
  });

  it('lets a fade through without a flash: samples that keep changing never get in', () => {
    const filter = new StableEdges();
    filter.offer(day);
    filter.offer(day);
    const mid = edges([190, 220, 248], [194, 228, 190]);
    expect(filter.offer(mid)).toBeNull();
    expect(filter.offer(white)).toBeNull();
    expect(filter.offer(mid)).toBeNull();
    expect(filter.offer(day)).toBeNull();
  });

  it('takes the new look after the change has settled', () => {
    const filter = new StableEdges();
    filter.offer(day);
    filter.offer(day);
    expect(filter.offer(night)).toBeNull();
    expect(filter.offer(night)).toEqual(night);
  });

  it('counts colours within the tolerance as the same', () => {
    expect(edgesClose(day, edges([121, 190, 240], [134, 200, 127]), 2)).toBe(true);
    expect(edgesClose(day, edges([125, 190, 240], [134, 201, 127]), 2)).toBe(false);
  });
});

describe('layoutStrips', () => {
  it('puts strips above and below a tall window, none beside', () => {
    const strips = layoutStrips({ w: 360, h: 800 }, { x: 0, y: 80, w: 360, h: 640 }, 1);
    expect(strips.top).toEqual({ x: 0, y: 0, w: 360, h: 81 });
    expect(strips.bottom).toEqual({ x: 0, y: 719, w: 360, h: 81 });
    expect(strips.left.w).toBe(0);
    expect(strips.right.w).toBe(0);
  });

  it('puts strips beside a wide window at its full height, none above', () => {
    const strips = layoutStrips({ w: 800, h: 600 }, { x: 231.25, y: 0, w: 337.5, h: 600 }, 1);
    expect(strips.left).toEqual({ x: 0, y: 0, w: 232.25, h: 600 });
    expect(strips.right).toEqual({ x: 567.75, y: 0, w: 232.25, h: 600 });
    expect(strips.top.h).toBe(0);
    expect(strips.bottom.h).toBe(0);
  });

  it('has no strips when the frame fills the window', () => {
    const strips = layoutStrips({ w: 360, h: 640 }, { x: 0, y: 0, w: 360, h: 640 });
    expect([strips.top.h, strips.bottom.h, strips.left.w, strips.right.w]).toEqual([0, 0, 0, 0]);
  });
});

describe('bandsGradientCss', () => {
  it('is one colour for one band and a gradient through the middles of the bands otherwise', () => {
    expect(bandsGradientCss([[1, 2, 3]])).toBe('rgb(1, 2, 3)');
    expect(
      bandsGradientCss([
        [1, 2, 3],
        [4, 5, 6],
      ]),
    ).toBe('linear-gradient(to bottom, rgb(1, 2, 3) 25.00%, rgb(4, 5, 6) 75.00%)');
  });
});

describe('smoothBands', () => {
  const sky: Rgb = [100, 180, 230];
  const ground: Rgb = [130, 200, 120];

  it('drops a streak of a few bands and keeps a step', () => {
    const streak: Rgb = [255, 0, 0];
    const bands = [
      sky,
      sky,
      sky,
      streak,
      streak,
      sky,
      sky,
      sky,
      sky,
      ground,
      ground,
      ground,
      ground,
      ground,
    ];
    const smooth = smoothBands(bands);
    expect(smooth[3]).toEqual(sky);
    expect(smooth[4]).toEqual(sky);
    expect(smooth[2]).toEqual(sky);
    expect(smooth.slice(0, 7).every((c) => c[0] === 100)).toBe(true);
    expect(smooth[12]).toEqual(ground);
    expect(smooth[13]).toEqual(ground);
  });
});
