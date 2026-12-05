import { BASE_HEIGHT, BASE_WIDTH } from './layout';

/** The ring runs this far past the farthest corner of the screen, base px. */
const OVERSHOOT = 30;

export interface WavePoint {
  readonly x: number;
  readonly y: number;
}

/** A box in base px (the part of the world the window shows). */
export interface WaveArea {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const FRAME: WaveArea = { x: 0, y: 0, width: BASE_WIDTH, height: BASE_HEIGHT };

/**
 * Radius at which a ring from `center` has left the whole `area`: the 360 x 640 frame, or since
 * Р8a the whole window around it (the sky and the hills beside the frame change with the theme too).
 */
export function fullRadius(center: WavePoint, area: WaveArea = FRAME): number {
  const left = area.x - center.x;
  const right = area.x + area.width - center.x;
  const top = area.y - center.y;
  const bottom = area.y + area.height - center.y;
  const far = Math.max(
    Math.hypot(left, top),
    Math.hypot(right, top),
    Math.hypot(left, bottom),
    Math.hypot(right, bottom),
  );
  return far + OVERSHOOT;
}
