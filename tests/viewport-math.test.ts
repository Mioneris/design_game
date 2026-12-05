import { describe, expect, it } from 'vitest';
import {
  CANVAS_LIMITS,
  fitFrame,
  pixelBudget,
  planCanvas,
} from '../src/presentation/viewport-math';

const PORTRAIT = { width: 360, height: 640 };

describe('planCanvas (Р8a)', () => {
  it('a phone keeps the frame at 720 × 1280 pixels at most (2 per base unit)', () => {
    const plan = planCanvas({ width: 412, height: 915 }, 2.625, PORTRAIT);
    const fit = fitFrame(plan.canvas, plan.pixelRatio, PORTRAIT);
    expect(fit.zoom).toBeCloseTo(2, 5);
    expect(fit.visible.width).toBeCloseTo(360, 0);
    expect(fit.visible.height).toBeGreaterThan(640);
  });

  it('a phone of exactly 9:16 is the canvas of before', () => {
    const plan = planCanvas({ width: 360, height: 640 }, 3, PORTRAIT);
    expect(plan.canvas).toEqual({ width: 720, height: 1280 });
  });

  it('a desktop at DPR 1 draws one pixel per CSS pixel within the budget', () => {
    const plan = planCanvas({ width: 1920, height: 1080 }, 1, PORTRAIT);
    expect(plan.pixelRatio).toBe(1);
    expect(plan.canvas).toEqual({ width: 1920, height: 1080 });
  });

  it('a wide monitor is held to the pixel budget', () => {
    const plan = planCanvas({ width: 2560, height: 1080 }, 1, PORTRAIT);
    expect(plan.canvas.width * plan.canvas.height).toBeLessThanOrEqual(
      CANVAS_LIMITS.maxPixelsLow * 1.001,
    );
    expect(plan.canvas.width / plan.canvas.height).toBeCloseTo(2560 / 1080, 2);
  });

  it('DPR 2 on a laptop is held to the frame zoom and the budget', () => {
    const plan = planCanvas({ width: 1920, height: 1080 }, 2, PORTRAIT);
    expect(plan.canvas.width * plan.canvas.height).toBeLessThanOrEqual(
      pixelBudget(2, CANVAS_LIMITS) * 1.001,
    );
    const fit = fitFrame(plan.canvas, plan.pixelRatio, PORTRAIT);
    expect(fit.zoom).toBeLessThanOrEqual(2 + 1e-9);
  });

  it('the budget grows from DPR 1 to DPR 2 and stays there', () => {
    expect(pixelBudget(1, CANVAS_LIMITS)).toBe(CANVAS_LIMITS.maxPixelsLow);
    expect(pixelBudget(1.5, CANVAS_LIMITS)).toBeGreaterThan(CANVAS_LIMITS.maxPixelsLow);
    expect(pixelBudget(3, CANVAS_LIMITS)).toBe(CANVAS_LIMITS.maxPixelsHigh);
  });
});

describe('fitFrame (Р8a)', () => {
  it.each([
    [1280, 720],
    [1920, 1080],
    [2560, 1080],
    [1024, 768],
    [768, 1024],
    [412, 915],
  ])('%i×%i: the frame is whole, centred and undistorted', (w, h) => {
    const plan = planCanvas({ width: w, height: h }, 1, PORTRAIT);
    const fit = fitFrame(plan.canvas, plan.pixelRatio, PORTRAIT);
    const { visible, frameOnPage } = fit;
    expect(visible.x).toBeLessThanOrEqual(1e-9);
    expect(visible.y).toBeLessThanOrEqual(1e-9);
    expect(visible.x + visible.width).toBeGreaterThanOrEqual(360 - 1e-9);
    expect(visible.y + visible.height).toBeGreaterThanOrEqual(640 - 1e-9);
    expect(visible.x + visible.width / 2).toBeCloseTo(180, 6);
    expect(visible.y + visible.height / 2).toBeCloseTo(320, 6);
    expect(frameOnPage.width / frameOnPage.height).toBeCloseTo(360 / 640, 2);
    expect(frameOnPage.x).toBeCloseTo((w - frameOnPage.width) / 2, 0);
    expect(frameOnPage.y).toBeCloseTo((h - frameOnPage.height) / 2, 0);
  });

  it('a landscape frame on 21:9 is fitted by its height, the sides continue', () => {
    const frame = { width: 800, height: 450 };
    const plan = planCanvas({ width: 2560, height: 1080 }, 1, frame);
    const fit = fitFrame(plan.canvas, plan.pixelRatio, frame);
    expect(fit.visible.height).toBeCloseTo(450, 6);
    expect(fit.visible.width).toBeGreaterThan(800);
  });
});
