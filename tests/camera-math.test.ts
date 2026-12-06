import { describe, expect, it } from 'vitest';
import {
  STOP_SPEED,
  clampFocus,
  containerPosition,
  inertiaStep,
  LEVEL_EPS,
  MIN_PINCH_DISTANCE,
  clampFocusNearHome,
  measurePinch,
  nextLevelScale,
  pinchFrame,
  WHEEL_NOTCH,
  wheelFrame,
  zoomLevels,
  type CameraFrame,
  type CameraSpace,
  type PinchLimits,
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

const space: CameraSpace = { anchor: ROOM_ANCHOR, window, bounds: ROOM_BOUNDS };
const home: CameraFrame = { scale: 1, focus: { x: 180, y: 239 } };
const limits: PinchLimits = { minScale: 1, maxScale: 2, gain: 1 };
const worldAt = (frame: CameraFrame, screen: { x: number; y: number }) => ({
  x: frame.focus.x + (screen.x - ROOM_ANCHOR.x) / frame.scale,
  y: frame.focus.y + (screen.y - ROOM_ANCHOR.y) / frame.scale,
});
/** Two fingers symmetric about `center`, `distance` apart on the x axis. */
const fingers = (center: { x: number; y: number }, distance: number) =>
  measurePinch(
    { x: center.x - distance / 2, y: center.y },
    { x: center.x + distance / 2, y: center.y },
  );
const pinch = (frame: CameraFrame, from: ReturnType<typeof fingers>, to: typeof from, l = limits) =>
  pinchFrame(frame, from, to, l, space, home);

describe('nextLevelScale', () => {
  const levels = [1, 1.4, 1.8];

  it('jumps to the nearest level above or below the current scale', () => {
    expect(nextLevelScale(1, 1, levels)).toBe(1.4);
    expect(nextLevelScale(1.4, 1, levels)).toBe(1.8);
    expect(nextLevelScale(1.2, 1, levels)).toBe(1.4);
    expect(nextLevelScale(1.2, -1, levels)).toBe(1);
    expect(nextLevelScale(1.55, -1, levels)).toBe(1.4);
    expect(nextLevelScale(1.55, 1, levels)).toBe(1.8);
  });

  it('has nothing beyond the ends', () => {
    expect(nextLevelScale(1.8, 1, levels)).toBeNull();
    expect(nextLevelScale(2, 1, levels)).toBeNull();
    expect(nextLevelScale(1, -1, levels)).toBeNull();
  });

  it('counts a scale within the tolerance as the level itself', () => {
    expect(nextLevelScale(1.4 + LEVEL_EPS / 2, -1, levels)).toBe(1);
    expect(nextLevelScale(1.4 - LEVEL_EPS / 2, 1, levels)).toBe(1.8);
  });

  it('copes with levels that collapsed into one', () => {
    expect(nextLevelScale(1.5, 1, [1.5, 1.5, 1.5])).toBeNull();
    expect(nextLevelScale(1.5, -1, [1.5, 1.5, 1.5])).toBeNull();
    expect(nextLevelScale(1.2, 1, [1.5, 1.5, 1.5])).toBe(1.5);
  });
});

describe('measurePinch', () => {
  it('gives the middle and the distance', () => {
    expect(measurePinch({ x: 10, y: 20 }, { x: 40, y: 60 })).toEqual({
      center: { x: 25, y: 40 },
      distance: 50,
    });
  });
});

describe('pinchFrame', () => {
  const frame: CameraFrame = { scale: 1.4, focus: { x: 180, y: 286 } };
  const middle = { x: 200, y: 260 };

  it('keeps the world point under the middle of the fingers', () => {
    const next = pinch(frame, fingers(middle, 80), fingers(middle, 100));
    expect(next.scale).toBeCloseTo(1.4 * 1.25);
    const before = worldAt(frame, middle);
    const after = worldAt(next, middle);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it('carries the room with the fingers when the middle moves', () => {
    const to = fingers({ x: 215, y: 250 }, 80);
    const next = pinch(frame, fingers(middle, 80), to);
    expect(next.scale).toBe(frame.scale);
    // the point that was under (200, 260) is now under (215, 250)
    const held = worldAt(frame, middle);
    const now = worldAt(next, { x: 215, y: 250 });
    expect(now.x).toBeCloseTo(held.x, 6);
    expect(now.y).toBeCloseTo(held.y, 6);
  });

  it('zooms out around the middle as well', () => {
    const close: CameraFrame = { scale: 1.8, focus: { x: 180, y: 286 } };
    const next = pinch(close, fingers(middle, 100), fingers(middle, 90));
    expect(next.scale).toBeCloseTo(1.8 * 0.9);
    expect(worldAt(next, middle).x).toBeCloseTo(worldAt(close, middle).x, 6);
    expect(worldAt(next, middle).y).toBeCloseTo(worldAt(close, middle).y, 6);
  });

  it('stays between the overview and the cap', () => {
    const wide = pinch(frame, fingers(middle, 40), fingers(middle, 400));
    expect(wide.scale).toBe(limits.maxScale);
    const narrow = pinch(frame, fingers(middle, 400), fingers(middle, 40));
    expect(narrow.scale).toBe(limits.minScale);
    const tuned = pinch(frame, fingers(middle, 40), fingers(middle, 400), {
      ...limits,
      minScale: 1.35,
      maxScale: 1.6,
    });
    expect(tuned.scale).toBe(1.6);
  });

  it('does not stick at a limit: the way back answers at once', () => {
    const atCap: CameraFrame = { scale: 2, focus: { x: 180, y: 286 } };
    const back = pinch(atCap, fingers(middle, 300), fingers(middle, 280));
    expect(back.scale).toBeLessThan(2);
  });

  it('scales its response with the gain', () => {
    const slow = pinch(frame, fingers(middle, 80), fingers(middle, 100), { ...limits, gain: 0.5 });
    const fast = pinch(frame, fingers(middle, 80), fingers(middle, 100), {
      ...limits,
      gain: 2,
      maxScale: 3,
    });
    expect(slow.scale).toBeCloseTo(1.4 * Math.sqrt(1.25));
    expect(fast.scale).toBeCloseTo(1.4 * 1.25 * 1.25);
    expect(pinch(frame, fingers(middle, 80), fingers(middle, 80)).scale).toBe(1.4);
  });

  it('keeps the room window inside the room, as the drag does', () => {
    // the middle is at the far left edge of the room: holding that point would show the yard
    const edge = { x: 5, y: 260 };
    const near: CameraFrame = { scale: 1.8, focus: clamp(0, 286, 1.8) };
    const next = pinch(near, fingers(edge, 60), fingers(edge, 90));
    const strict = clamp(next.focus.x, next.focus.y, next.scale);
    expect(next.focus.x).toBeCloseTo(strict.x, 6);
    expect(next.focus.y).toBeCloseTo(strict.y, 6);
    expect(next.focus.x - (ROOM_ANCHOR.x - window.left) / next.scale).toBeGreaterThanOrEqual(
      ROOM_BOUNDS.left - 1e-6,
    );
  });

  it('ignores the spread of fingers that are practically on top of each other', () => {
    const next = pinch(frame, fingers(middle, MIN_PINCH_DISTANCE / 2), fingers(middle, 200));
    expect(next.scale).toBe(frame.scale);
    expect(pinch(frame, fingers(middle, 0), fingers(middle, 50)).scale).toBe(frame.scale);
  });

  it('does not jump the room when it starts on the overview', () => {
    const start: CameraFrame = home;
    const first = pinch(start, fingers({ x: 180, y: 239 }, 100), fingers({ x: 180, y: 239 }, 101));
    // a 1% step moves the focus by about a pixel (the pull fades smoothly), not by tens
    expect(Math.abs(first.focus.x - home.focus.x)).toBeLessThan(2);
    expect(Math.abs(first.focus.y - home.focus.y)).toBeLessThan(2);
    // the plain clamp would have moved the overview's focus by tens of px
    expect(Math.abs(clamp(home.focus.x, home.focus.y, 1).y - home.focus.y)).toBeGreaterThan(30);
  });
});

describe('clampFocusNearHome', () => {
  it('is the plain clamp one span above the overview and beyond', () => {
    for (const scale of [1.4, 1.6, 1.8, 2]) {
      for (const [x, y] of [
        [180, 239],
        [-50, 400],
        [500, 100],
      ] as const) {
        expect(clampFocusNearHome({ x, y }, scale, space, home)).toEqual(clamp(x, y, scale));
      }
    }
  });

  it('accepts the overview focus on the overview and eases off above it', () => {
    expect(clampFocusNearHome(home.focus, 1, space, home)).toEqual(home.focus);
    let last = 239;
    for (const scale of [1.05, 1.1, 1.2, 1.3, 1.4]) {
      const y = clampFocusNearHome(home.focus, scale, space, home).y;
      expect(y).toBeGreaterThanOrEqual(last);
      last = y;
    }
  });

  it('adds nothing when the overview focus is legal anyway', () => {
    const tuned: CameraFrame = { scale: 1.6, focus: { x: 180, y: 290 } };
    expect(clampFocusNearHome({ x: 100, y: 300 }, 1.7, space, tuned)).toEqual(clamp(100, 300, 1.7));
  });
});

describe('wheelFrame (Р8c: the mouse wheel zooms like a pinch)', () => {
  const space: CameraSpace = {
    anchor: { x: 365, y: 187 },
    window: { left: 200, top: 48, right: 530, bottom: 450 },
    bounds: ROOM_BOUNDS,
  };
  const home: CameraFrame = { scale: 1, focus: { x: 180, y: 239 } };
  const limits = { minScale: 1, maxScale: 2, gain: 1 };

  it('a notch away from the player zooms in by the step, one towards the player zooms out', () => {
    const inFrame = wheelFrame(home, { x: 365, y: 187 }, -WHEEL_NOTCH, 0.15, limits, space, home);
    expect(inFrame.scale).toBeCloseTo(1.15, 6);
    const back = wheelFrame(inFrame, { x: 365, y: 187 }, WHEEL_NOTCH, 0.15, limits, space, home);
    expect(back.scale).toBeCloseTo(1, 6);
  });

  it('the world point under the cursor stays under it', () => {
    const frame: CameraFrame = { scale: 1.4, focus: { x: 180, y: 260 } };
    const at = { x: 330, y: 220 };
    const next = wheelFrame(frame, at, -WHEEL_NOTCH, 0.15, limits, space, home);
    const worldBefore = {
      x: frame.focus.x + (at.x - space.anchor.x) / frame.scale,
      y: frame.focus.y + (at.y - space.anchor.y) / frame.scale,
    };
    const worldAfter = {
      x: next.focus.x + (at.x - space.anchor.x) / next.scale,
      y: next.focus.y + (at.y - space.anchor.y) / next.scale,
    };
    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 4);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 4);
  });

  it('stays between the pinch limits however far the wheel turns', () => {
    expect(wheelFrame(home, { x: 365, y: 187 }, -5000, 0.15, limits, space, home).scale).toBe(2);
    expect(wheelFrame(home, { x: 365, y: 187 }, 5000, 0.15, limits, space, home).scale).toBe(1);
    // 1.0 to 2.0 in about five notches of 0.15.
    let frame = home;
    let notches = 0;
    while (frame.scale < 2 && notches < 20) {
      frame = wheelFrame(frame, { x: 365, y: 187 }, -WHEEL_NOTCH, 0.15, limits, space, home);
      notches++;
    }
    expect(notches).toBe(5);
  });

  it('a touchpad gives small deltas: a share of a notch', () => {
    const next = wheelFrame(home, { x: 365, y: 187 }, -10, 0.15, limits, space, home);
    expect(next.scale).toBeCloseTo(Math.pow(1.15, 0.1), 6);
  });
});
