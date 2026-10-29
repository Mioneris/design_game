import { describe, expect, it } from 'vitest';
import {
  bubblesDone,
  fallDurationMs,
  fallPose,
  PACKAGING_BOTTOM,
  parcelAnchor,
  parcelScale,
  pullProgress,
  swipeProgress,
  travelled,
} from '../src/presentation/parcel-math';

const FALL = { fallMs: 700, height: 150, bounceMs: 260, bounceHeight: 14 };

describe('fallPose', () => {
  it('starts at the full height with a small shadow', () => {
    const pose = fallPose(0, FALL);
    expect(pose.lift).toBe(150);
    expect(pose.shadow).toBeCloseTo(0.35);
    expect(pose.landed).toBe(false);
  });

  it('speeds up on the way down and has the full shadow at the impact', () => {
    const half = fallPose(350, FALL);
    expect(half.lift).toBeCloseTo(112.5); // gravity: a quarter of the way after half the time
    const hit = fallPose(700, FALL);
    expect(hit.lift).toBeCloseTo(0);
    expect(hit.shadow).toBeCloseTo(1);
    expect(hit.landed).toBe(true);
    expect(hit.done).toBe(false);
  });

  it('bounces once to the bounce height and then rests', () => {
    expect(fallPose(700 + 130, FALL).lift).toBeCloseTo(14);
    expect(fallPose(700 + 260, FALL)).toMatchObject({ lift: 0, shadow: 1, done: true });
    expect(fallDurationMs(FALL)).toBe(960);
    expect(fallPose(5000, FALL).done).toBe(true);
  });

  it('copes with no bounce at all', () => {
    const flat = { ...FALL, bounceMs: 100, bounceHeight: 0 };
    expect(fallPose(750, flat).lift).toBe(0);
  });
});

describe('parcel size and place', () => {
  const limits = { min: 0.8, max: 1.9 };

  it('covers most of the item and is held between the limits', () => {
    expect(parcelScale({ w: 68, h: 74 }, limits)).toBeCloseTo(0.85);
    expect(parcelScale({ w: 20, h: 20 }, limits)).toBe(0.8);
    expect(parcelScale({ w: 400, h: 100 }, limits)).toBe(1.9);
  });

  it('stands on the lowest point of the item, in its middle', () => {
    const at = parcelAnchor({ x: 100, y: 200, w: 60, h: 80 }, 2);
    expect(at).toEqual({ x: 130, y: 280 - PACKAGING_BOTTOM * 2 });
  });
});

describe('gesture progress', () => {
  it('pull grows with the distance and stops at one', () => {
    expect(pullProgress(22, 44)).toBe(0.5);
    expect(pullProgress(99, 44)).toBe(1);
    expect(pullProgress(-3, 44)).toBe(0);
    expect(pullProgress(0, 0)).toBe(1);
  });

  it('a roll swipe is the length of the way, whichever way it leads', () => {
    const need = 70;
    expect(swipeProgress(0, { x: 0, y: 0 }, { x: 30, y: 40 }, need)).toBeCloseTo(50 / 70);
    // Back and forth counts too; so does a step across the roll's axis (iso 2:1).
    expect(swipeProgress(0.6, { x: 30, y: 0 }, { x: 0, y: 0 }, need)).toBe(1);
    expect(swipeProgress(0, { x: 0, y: 0 }, { x: -0.447 * 40, y: 0.894 * 40 }, need)).toBeCloseTo(
      40 / 70,
    );
    expect(swipeProgress(0.3, { x: 5, y: 5 }, { x: 5, y: 5 }, need)).toBeCloseTo(0.3);
    expect(travelled({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });

  it('a short stroke of the finger on a 360 px screen opens the roll, from any direction', () => {
    const need = 70;
    const directions = [
      [1, 0],
      [0, 1],
      [0.894, 0.447],
      [-0.447, 0.894],
      [0.894, -0.447],
    ] as const;
    for (const [dx, dy] of directions) {
      // A stroke of 14 events, 6 px each: 84 px, a quarter of the screen's width.
      let progress = 0;
      let at = { x: 100, y: 300 };
      for (let i = 0; i < 14; i++) {
        const next = { x: at.x + dx * 6, y: at.y + dy * 6 };
        progress = swipeProgress(progress, at, next, need);
        at = next;
      }
      expect(progress, `${dx},${dy}`).toBe(1);
    }
  });

  it('the wrap falls once enough bubbles are popped', () => {
    expect(bubblesDone(8, 11, 0.75)).toBe(false);
    expect(bubblesDone(9, 11, 0.75)).toBe(true);
    expect(bubblesDone(0, 0, 0.75)).toBe(false);
  });
});
