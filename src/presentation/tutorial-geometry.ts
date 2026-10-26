import type { Point, Rect } from './camera-math';
import { inDeliveryArea } from './delivery-geometry';

/** What the finger of the tutorial shows: a tap, a drag from A to B, or a rub back and forth. */
export type Gesture =
  | { readonly kind: 'tap'; readonly at: Point }
  | { readonly kind: 'drag'; readonly from: Point; readonly to: Point }
  | { readonly kind: 'rub'; readonly at: Point };

/** Where the finger is and how it looks at a moment of the loop. */
export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly alpha: number;
}

/** Half-width and drift of the rubbing, base px. */
const RUB_SWING = 16;
const RUB_DRIFT = 6;
const RUB_STROKES = 3;
const PRESSED = 0.84;
/** How far past the edge of the lit area the dragged piece is shown going. */
const PAST_EDGE = 14;
const REACH = 420;
const STEP = 4;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => v * v * (3 - 2 * v);
/** Progress of `p` through [from, to], 0..1. */
const within = (p: number, from: number, to: number): number => clamp01((p - from) / (to - from));

/**
 * The point the dragged piece is led to: from the piece, straight away from the middle of the room
 * until the lit delivery area is reached, and a little further in.
 */
export function deliveryTarget(
  from: Point,
  plate: readonly Point[],
  window: Rect,
  inset: number,
): Point | null {
  const xs = plate.map((p) => p.x);
  const ys = plate.map((p) => p.y);
  const center = {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
  const length = Math.hypot(from.x - center.x, from.y - center.y);
  // A piece lying exactly in the middle has no "away": lead it up.
  const heading =
    length === 0
      ? { x: 0, y: -1 }
      : { x: (from.x - center.x) / length, y: (from.y - center.y) / length };
  for (let d = 0; d <= REACH; d += STEP) {
    const p = { x: from.x + heading.x * d, y: from.y + heading.y * d };
    if (inDeliveryArea(p, window, plate, inset)) {
      return { x: p.x + heading.x * PAST_EDGE, y: p.y + heading.y * PAST_EDGE };
    }
  }
  return null;
}

/**
 * One frame of the loop, `p` in [0, 1): the finger fades in, presses, does its gesture, lets go and
 * fades out. Pure, so the demo can be checked without a scene.
 */
export function fingerPose(gesture: Gesture, p: number): Pose {
  const fadeIn = smooth(within(p, 0, 0.14));
  const fadeOut = 1 - smooth(within(p, 0.88, 1));
  const alpha = Math.min(fadeIn, fadeOut);
  switch (gesture.kind) {
    case 'tap': {
      const press = smooth(within(p, 0.2, 0.4)) - smooth(within(p, 0.48, 0.66));
      return {
        ...gesture.at,
        y: gesture.at.y + 3 * press,
        scale: 1 - (1 - PRESSED) * press,
        alpha,
      };
    }
    case 'drag': {
      const press = smooth(within(p, 0.16, 0.26)) - smooth(within(p, 0.78, 0.86));
      const travel = smooth(within(p, 0.26, 0.76));
      const { from, to } = gesture;
      return {
        x: from.x + (to.x - from.x) * travel,
        y: from.y + (to.y - from.y) * travel,
        scale: 1 - (1 - PRESSED) * press,
        alpha,
      };
    }
    case 'rub': {
      const press = smooth(within(p, 0.14, 0.24)) - smooth(within(p, 0.8, 0.88));
      const q = within(p, 0.22, 0.82);
      return {
        x: gesture.at.x + RUB_SWING * Math.sin(2 * Math.PI * RUB_STROKES * q),
        y: gesture.at.y - RUB_DRIFT + 2 * RUB_DRIFT * q,
        scale: 1 - (1 - PRESSED) * press,
        alpha,
      };
    }
  }
}
