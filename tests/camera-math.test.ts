import { describe, expect, it } from 'vitest';
import {
  STOP_SPEED,
  clampFocus,
  containerPosition,
  inertiaStep,
  stepLevel,
  zoomLevels,
} from '../src/presentation/camera-math';
import { ROOM_BOUNDS } from '../src/presentation/iso';
import { ROOM_ANCHOR, SCREEN } from '../src/presentation/layout';

const window = SCREEN.roomWindow;
const clamp = (x: number, y: number, scale: number) =>
  clampFocus({ x, y }, scale, ROOM_ANCHOR, window, ROOM_BOUNDS);

describe('camera frame', () => {
  it('puts the focus point at the anchor', () => {
    const at = containerPosition({ scale: 2, focus: { x: 100, y: 50 } }, { x: 180, y: 239 });
    expect(at).toEqual({ x: -20, y: 139 });
    // the world point (100, 50) lands at 2 * 100 + (-20), 2 * 50 + 139
    expect(100 * 2 + at.x).toBe(180);
    expect(50 * 2 + at.y).toBe(239);
  });
});

describe('clampFocus', () => {
  it('keeps the room window inside the room when it is closer than the room', () => {
    const scale = 1.8;
    const farLeft = clamp(-999, 286, scale);
    const farRight = clamp(999, 286, scale);
    // the left edge of the window is at focus.x - anchor.x / scale
    expect(farLeft.x - (ROOM_ANCHOR.x - window.left) / scale).toBeCloseTo(ROOM_BOUNDS.left);
    expect(farRight.x + (window.right - ROOM_ANCHOR.x) / scale).toBeCloseTo(ROOM_BOUNDS.right);
    const top = clamp(180, -999, scale);
    const bottom = clamp(180, 999, scale);
    expect(top.y - (ROOM_ANCHOR.y - window.top) / scale).toBeCloseTo(ROOM_BOUNDS.top);
    expect(bottom.y + (window.bottom - ROOM_ANCHOR.y) / scale).toBeCloseTo(ROOM_BOUNDS.bottom);
  });

  it('leaves a focus that is inside alone', () => {
    expect(clamp(180, 290, 1.8)).toEqual({ x: 180, y: 290 });
  });

  it('centres the room along an axis where it is smaller than the window', () => {
    // at scale 1 the room (312 wide) fits the 360 wide window
    const centred = clamp(40, 286, 1);
    expect(centred.x).toBeCloseTo((ROOM_BOUNDS.left + ROOM_BOUNDS.right) / 2);
  });

  it('is the same for any focus that is out of bounds in the same direction', () => {
    expect(clamp(-500, 290, 2)).toEqual(clamp(-900, 290, 2));
  });
});

describe('zoom levels', () => {
  it('are non-decreasing whatever the sliders say', () => {
    expect(zoomLevels(1.35, 1.6, 1.8)).toEqual([1.35, 1.6, 1.8]);
    expect(zoomLevels(1.5, 1.2, 1.3)).toEqual([1.5, 1.5, 1.5]);
    expect(zoomLevels(1.2, 1.9, 1.4)).toEqual([1.2, 1.9, 1.9]);
  });

  it('steps one level and stops at both ends', () => {
    expect(stepLevel(0, 1, 3)).toBe(1);
    expect(stepLevel(2, 1, 3)).toBe(2);
    expect(stepLevel(2, -1, 3)).toBe(1);
    expect(stepLevel(0, -1, 3)).toBe(0);
  });
});

describe('inertiaStep', () => {
  it('slows down and covers the same distance whatever the frame length', () => {
    const k = 6;
    let one = { distance: 0, speed: 1 };
    let total = 0;
    // 500 ms: the speed is still above the stop speed at the end
    for (let i = 0; i < 50; i++) {
      one = inertiaStep(one.speed, 10, k);
      total += one.distance;
    }
    const whole = inertiaStep(1, 500, k);
    expect(total).toBeCloseTo(whole.distance, 6);
    expect(whole.distance).toBeCloseTo((1 - Math.exp(-k / 2)) / (k / 1000), 6);
  });

  it('stops under the stop speed', () => {
    expect(inertiaStep(STOP_SPEED * 1.001, 1000, 6).speed).toBe(0);
    expect(inertiaStep(1, 16, 6).speed).toBeGreaterThan(0);
  });

  it('keeps the direction', () => {
    expect(inertiaStep(-0.5, 16, 6).distance).toBeLessThan(0);
    expect(inertiaStep(-0.5, 16, 6).speed).toBeLessThan(0);
  });
});
