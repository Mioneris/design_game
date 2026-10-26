import type { Point, Rect } from './camera-math';

/** Pure maths of a thrown piece (no Phaser), so that it can be tested like camera-math. */
export interface Sample {
  readonly x: number;
  readonly y: number;
  /** ms */
  readonly t: number;
}

export interface Velocity {
  /** px/s */
  readonly x: number;
  readonly y: number;
  readonly speed: number;
}

export const STILL: Velocity = { x: 0, y: 0, speed: 0 };

/**
 * Speed of the finger at the moment it lets go: from the samples of the last `windowMs`. A finger
 * that rested (the newest sample is older than `restMs`) throws nothing.
 */
export function velocityOf(
  samples: readonly Sample[],
  now: number,
  windowMs = 100,
  restMs = 80,
): Velocity {
  const last = samples[samples.length - 1];
  if (!last || now - last.t > restMs) return STILL;
  const recent = samples.filter((s) => last.t - s.t <= windowMs);
  const first = recent[0];
  if (!first || first === last || last.t === first.t) return STILL;
  const dt = (last.t - first.t) / 1000;
  const x = (last.x - first.x) / dt;
  const y = (last.y - first.y) / dt;
  return { x, y, speed: Math.hypot(x, y) };
}

/** Unit vector from `from` to `to`; `fallback` when they coincide. */
export function directionBetween(from: Point, to: Point, fallback: Point = { x: 0, y: 1 }): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return length === 0 ? fallback : { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

/**
 * Where a piece thrown from `from` along `direction` has left the frame: the first point past the
 * rect's edge by `margin`, so that it is out of sight when the flight ends.
 */
export function exitPoint(from: Point, direction: Point, frame: Rect, margin: number): Point {
  const limits: number[] = [];
  if (direction.x > 0) limits.push((frame.right + margin - from.x) / direction.x);
  if (direction.x < 0) limits.push((frame.left - margin - from.x) / direction.x);
  if (direction.y > 0) limits.push((frame.bottom + margin - from.y) / direction.y);
  if (direction.y < 0) limits.push((frame.top - margin - from.y) / direction.y);
  const distance = Math.max(0, Math.min(...limits.filter((d) => Number.isFinite(d))));
  return { x: from.x + direction.x * distance, y: from.y + direction.y * distance };
}

/** The point pulled into the rect. */
export function clampTo(p: Point, rect: Rect): Point {
  return {
    x: Math.min(rect.right, Math.max(rect.left, p.x)),
    y: Math.min(rect.bottom, Math.max(rect.top, p.y)),
  };
}
