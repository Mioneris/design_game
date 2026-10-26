/** Pure geometry of the room camera (no Phaser), so that it can be tested like strip-math. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * The camera is a scale and a world point (`focus`) that sits at a fixed screen point (`anchor`),
 * the middle of the room window. The world container is drawn at `anchor - focus * scale`.
 */
export interface CameraFrame {
  readonly scale: number;
  readonly focus: Point;
}

export function containerPosition(frame: CameraFrame, anchor: Point): Point {
  return { x: anchor.x - frame.focus.x * frame.scale, y: anchor.y - frame.focus.y * frame.scale };
}

/**
 * Where the focus may be so that the room window shows only the room: the window's edges stay
 * inside `bounds`. When the window is wider (or taller) than the room at this scale, the room is
 * centred along that axis instead.
 */
export function clampFocus(
  focus: Point,
  scale: number,
  anchor: Point,
  window: Rect,
  bounds: Rect,
): Point {
  const axis = (value: number, a: number, w0: number, w1: number, b0: number, b1: number) => {
    const low = b0 + (a - w0) / scale;
    const high = b1 - (w1 - a) / scale;
    return low > high ? (low + high) / 2 : Math.min(high, Math.max(low, value));
  };
  return {
    x: axis(focus.x, anchor.x, window.left, window.right, bounds.left, bounds.right),
    y: axis(focus.y, anchor.y, window.top, window.bottom, bounds.top, bounds.bottom),
  };
}

/** Scales of the zoom levels, lowest first; a level never goes below the one before it. */
export function zoomLevels(overview: number, middle: number, zone: number): readonly number[] {
  const mid = Math.max(overview, middle);
  return [overview, mid, Math.max(mid, zone)];
}

/** The level one step up (+1) or down (-1), kept inside 0..count-1. */
export function stepLevel(level: number, direction: 1 | -1, count: number): number {
  return Math.min(count - 1, Math.max(0, level + direction));
}

/** Speed (px per ms) below which a thrown room stops. */
export const STOP_SPEED = 0.01;

/**
 * One frame of the room gliding after the finger has let go: speed falls by e^-k per second.
 * Returns the distance covered in `dtMs` (integral of the decay, not speed x dt, so frame
 * length does not change how far the room goes) and the speed left.
 */
export function inertiaStep(
  speed: number,
  dtMs: number,
  frictionPerSec: number,
): { distance: number; speed: number } {
  const k = frictionPerSec / 1000;
  const decay = Math.exp(-k * dtMs);
  const left = speed * decay;
  return { distance: (speed * (1 - decay)) / k, speed: Math.abs(left) < STOP_SPEED ? 0 : left };
}
