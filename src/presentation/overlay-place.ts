import type { Size } from './viewport-math';

/**
 * Р8b: a panel drawn on the portrait grid (settings, catalog) put into another frame, and the veil
 * or dim under it that still covers the whole window. Pure.
 */

/** A container drawn on the portrait grid, moved by (x, y) and scaled into the screen's frame. */
export interface OverlayPlace {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

export const IN_PLACE: OverlayPlace = { x: 0, y: 0, scale: 1 };

/**
 * The rectangle a full-window veil or dim takes, in the coordinates of its container, and the part of
 * it that takes touches (the frame): a container moved by (x, y) and scaled by `scale` over a frame
 * of `frame` size, `bleed` past it on every side.
 */
export function overlayRect(
  frame: Size,
  bleed: number,
  place: OverlayPlace = IN_PLACE,
): {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly touch: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
} {
  const s = place.scale;
  const x = (-bleed - place.x) / s;
  const y = (-bleed - place.y) / s;
  return {
    x,
    y,
    width: (frame.width + 2 * bleed) / s,
    height: (frame.height + 2 * bleed) / s,
    // Relative to the rectangle's own top-left corner (its origin is 0, 0).
    touch: { x: bleed / s, y: bleed / s, width: frame.width / s, height: frame.height / s },
  };
}

/**
 * A portrait panel shown in a landscape frame before its own landscape grid (Р8d): centred and
 * scaled down to fit the frame's height (the catalog: 360 × 640 into 800 × 450 is × 0.70).
 */
export function fitColumn(column: Size, frame: Size): OverlayPlace {
  const scale = Math.min(1, frame.width / column.width, frame.height / column.height);
  return {
    x: (frame.width - column.width * scale) / 2,
    y: (frame.height - column.height * scale) / 2,
    scale,
  };
}
