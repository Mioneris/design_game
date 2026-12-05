/**
 * Р8a: the canvas over the whole window and the logical frame inside it. Pure maths without Phaser
 * or the page (the tests reach it): how many pixels the canvas has, how the camera of a scene fits
 * its frame into them, and what part of the world the canvas shows around the frame.
 */

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CanvasLimits {
  /**
   * The most canvas pixels per base unit of the frame: the art is drawn ×2 (T6, T9), so a sharper
   * canvas only costs fill rate. On a phone this keeps the frame at the 720 × 1280 of before.
   */
  readonly maxFrameZoom: number;
  /** The most canvas pixels at DPR 1 and at DPR 2 and above (between them, in proportion). */
  readonly maxPixelsLow: number;
  readonly maxPixelsHigh: number;
}

/** Decided by the FPS measurements of Р8a (reports/R8a.md): 1920 × 1080 at DPR 1, 2560 × 1440 at DPR 2. */
export const CANVAS_LIMITS: CanvasLimits = {
  maxFrameZoom: 2,
  maxPixelsLow: 2_100_000,
  maxPixelsHigh: 3_700_000,
};

/** How many canvas pixels at most for this device pixel ratio. */
export function pixelBudget(dpr: number, limits: CanvasLimits): number {
  const t = Math.min(1, Math.max(0, dpr - 1));
  return limits.maxPixelsLow + (limits.maxPixelsHigh - limits.maxPixelsLow) * t;
}

/** CSS pixels per base unit when `frame` is fitted into `window` by its smaller side. */
export function fitScale(window: Size, frame: Size): number {
  return Math.min(window.width / frame.width, window.height / frame.height);
}

export interface CanvasPlan {
  /** The canvas's own pixels (its drawing buffer). */
  readonly canvas: Size;
  /** Canvas pixels per CSS pixel (≤ the device pixel ratio). */
  readonly pixelRatio: number;
}

/**
 * The canvas for a window: as many pixels as the screen has (DPR), but no more than `maxFrameZoom`
 * per base unit of `frame` and no more than the pixel budget. Never under one canvas pixel per
 * base unit, so a tiny window stays legible.
 */
export function planCanvas(
  window: Size,
  dpr: number,
  frame: Size,
  limits: CanvasLimits = CANVAS_LIMITS,
): CanvasPlan {
  const w = Math.max(1, window.width);
  const h = Math.max(1, window.height);
  const fit = fitScale({ width: w, height: h }, frame);
  const byFrame = limits.maxFrameZoom / fit;
  const byBudget = Math.sqrt(pixelBudget(dpr, limits) / (w * h));
  const ratio = Math.max(Math.min(Math.max(dpr, 0.5), byFrame, byBudget), 1 / fit);
  return {
    canvas: {
      width: Math.max(1, Math.round(w * ratio)),
      height: Math.max(1, Math.round(h * ratio)),
    },
    pixelRatio: ratio,
  };
}

export interface FrameFit {
  /** The camera's zoom: canvas pixels per base unit. */
  readonly zoom: number;
  /** The part of the world the canvas shows, in base units; the frame is in its middle. */
  readonly visible: Rect;
  /** The frame on the page, CSS px (for the audit and the dev panel). */
  readonly frameOnPage: Rect;
}

/** How a scene's camera shows `frame` (base units from 0, 0) in the middle of the canvas. */
export function fitFrame(canvas: Size, pixelRatio: number, frame: Size): FrameFit {
  const zoom = fitScale(canvas, frame);
  const width = canvas.width / zoom;
  const height = canvas.height / zoom;
  const visible = {
    x: (frame.width - width) / 2,
    y: (frame.height - height) / 2,
    width,
    height,
  };
  const css = zoom / pixelRatio;
  const page = { width: canvas.width / pixelRatio, height: canvas.height / pixelRatio };
  return {
    zoom,
    visible,
    frameOnPage: {
      x: (page.width - frame.width * css) / 2,
      y: (page.height - frame.height * css) / 2,
      width: frame.width * css,
      height: frame.height * css,
    },
  };
}
