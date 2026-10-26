/** Maths of the hub's camera: zoom into a window and back, the veil of the same colour as the glass. */

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Position and scale of the container the camera moves (the hub's stage). */
export interface Transform {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

export const IDENTITY: Transform = { x: 0, y: 0, scale: 1 };

/** The transform that shows the world point `target` at the screen point `focus` at `scale`. */
export function focusTransform(target: Point, focus: Point, scale: number): Transform {
  return { x: focus.x - target.x * scale, y: focus.y - target.y * scale, scale };
}

/**
 * Straight interpolation of position and scale together: a world point then moves along a straight
 * line on the screen from where it was to where the target transform puts it.
 */
export function lerpTransform(from: Transform, to: Transform, t: number): Transform {
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    scale: from.scale + (to.scale - from.scale) * t,
  };
}

/** Opacity of the veil along a zoom: clear until `from` of the way, then rising to opaque at the end. */
export function veilAlpha(progress: number, from: number): number {
  if (from >= 1) return progress >= 1 ? 1 : 0;
  if (progress <= from) return 0;
  return Math.min(1, (progress - from) / (1 - from));
}

/** Opacity of the screen's own UI along a zoom: gone within the first third. */
export function uiAlpha(progress: number): number {
  return Math.min(1, Math.max(0, 1 - progress * 3));
}

/** Horizontal wrap of a drifting cloud: leaves on the right, comes back on the left. */
export function wrapDrift(x: number, left: number, right: number): number {
  const span = right - left;
  if (span <= 0) return x;
  return left + ((((x - left) % span) + span) % span);
}
