import { BASE_HEIGHT, BASE_WIDTH } from './layout';

/** The ring runs this far past the farthest corner of the screen, base px. */
const OVERSHOOT = 30;

export interface WavePoint {
  readonly x: number;
  readonly y: number;
}

/** Radius at which a ring from `center` has left the whole 360 x 640 screen. */
export function fullRadius(center: WavePoint): number {
  const far = Math.max(
    Math.hypot(center.x, center.y),
    Math.hypot(BASE_WIDTH - center.x, center.y),
    Math.hypot(center.x, BASE_HEIGHT - center.y),
    Math.hypot(BASE_WIDTH - center.x, BASE_HEIGHT - center.y),
  );
  return far + OVERSHOOT;
}
