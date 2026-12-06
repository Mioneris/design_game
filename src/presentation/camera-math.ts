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

/** Scales closer than this count as the same scale (a level reached by a tween or a pinch). */
export const LEVEL_EPS = 0.005;

/**
 * The scale of the nearest level above (+1) or below (-1) `scale`, or null when there is none.
 * Levels are the "+" / "-" stops; the camera may rest between them after a pinch.
 */
export function nextLevelScale(
  scale: number,
  direction: 1 | -1,
  levels: readonly number[],
): number | null {
  const candidates =
    direction === 1
      ? levels.filter((level) => level > scale + LEVEL_EPS)
      : levels.filter((level) => level < scale - LEVEL_EPS);
  if (candidates.length === 0) return null;
  return direction === 1 ? Math.min(...candidates) : Math.max(...candidates);
}

/** Where the camera sits on the screen: the anchor, the room window and the room's bounds. */
export interface CameraSpace {
  readonly anchor: Point;
  readonly window: Rect;
  readonly bounds: Rect;
}

/**
 * The overview rests on a hand-tuned focus that may lie outside what `clampFocus` allows (the room
 * is smaller than the window there, so the clamp centres it). Right above the overview that
 * difference fades out over this much scale, so that a pinch or a drag starting on the overview
 * does not jump the room.
 */
export const HOME_SPAN = 0.4;

function homeOffset(scale: number, home: CameraFrame, space: CameraSpace): Point {
  const strict = clampFocus(home.focus, home.scale, space.anchor, space.window, space.bounds);
  const fade = Math.min(1, Math.max(0, 1 - (scale - home.scale) / HOME_SPAN));
  return { x: (home.focus.x - strict.x) * fade, y: (home.focus.y - strict.y) * fade };
}

/** `clampFocus` with the overview's own focus counted as allowed near the overview scale. */
export function clampFocusNearHome(
  focus: Point,
  scale: number,
  space: CameraSpace,
  home: CameraFrame,
): Point {
  const offset = homeOffset(scale, home, space);
  const strict = clampFocus(
    { x: focus.x - offset.x, y: focus.y - offset.y },
    scale,
    space.anchor,
    space.window,
    space.bounds,
  );
  return { x: strict.x + offset.x, y: strict.y + offset.y };
}

/** Two fingers: the point between them and the distance. */
export interface Pinch {
  readonly center: Point;
  readonly distance: number;
}

export function measurePinch(a: Point, b: Point): Pinch {
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.hypot(b.x - a.x, b.y - a.y),
  };
}

export interface PinchLimits {
  readonly minScale: number;
  readonly maxScale: number;
  /** Sensitivity: the scale follows the spread of the fingers to this power (1 = one to one). */
  readonly gain: number;
}

/** Fingers closer than this (px) give no usable ratio. */
export const MIN_PINCH_DISTANCE = 4;

/**
 * One step of a pinch, from the fingers `from` to the fingers `to`. The scale follows the spread
 * (`ratio ^ gain`) between the limits; the world point that lay under the middle of the fingers
 * ends up under their new middle, so the same step zooms around the fingers and carries the room
 * with them. The room's bounds apply as for the drag.
 */
export function pinchFrame(
  frame: CameraFrame,
  from: Pinch,
  to: Pinch,
  limits: PinchLimits,
  space: CameraSpace,
  home: CameraFrame,
): CameraFrame {
  const ratio = from.distance < MIN_PINCH_DISTANCE ? 1 : to.distance / from.distance;
  const wanted = frame.scale * Math.pow(ratio, limits.gain);
  const scale = Math.min(limits.maxScale, Math.max(limits.minScale, wanted));
  const { anchor } = space;
  const held = {
    x: frame.focus.x + (from.center.x - anchor.x) / frame.scale,
    y: frame.focus.y + (from.center.y - anchor.y) / frame.scale,
  };
  const focus = {
    x: held.x - (to.center.x - anchor.x) / scale,
    y: held.y - (to.center.y - anchor.y) / scale,
  };
  return { scale, focus: clampFocusNearHome(focus, scale, space, home) };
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

/** `deltaY` of one notch of a mouse wheel (browsers give 100 per line-sized step). */
export const WHEEL_NOTCH = 100;

/**
 * Р8c: one turn of the mouse wheel as a pinch around the cursor: the world point under `at` stays
 * under it, the scale goes up (wheel away from the player, `deltaY` < 0) or down by `step` of scale
 * per notch (`(1 + step) ^ notches`), within the pinch's limits; the room's bounds apply as for the
 * drag.
 */
export function wheelFrame(
  frame: CameraFrame,
  at: Point,
  deltaY: number,
  step: number,
  limits: PinchLimits,
  space: CameraSpace,
  home: CameraFrame,
): CameraFrame {
  const notches = -deltaY / WHEEL_NOTCH;
  const ratio = Math.pow(1 + Math.max(0, step), notches);
  const from: Pinch = { center: at, distance: WHEEL_NOTCH };
  const to: Pinch = { center: at, distance: WHEEL_NOTCH * ratio };
  return pinchFrame(frame, from, to, limits, space, home);
}
