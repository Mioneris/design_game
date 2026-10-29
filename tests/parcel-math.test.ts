import { describe, expect, it } from 'vitest';
import {
  alongAxis,
  bubblesDone,
  fallDurationMs,
  fallPose,
  PACKAGING_BOTTOM,
  parcelAnchor,
  parcelScale,
  pullProgress,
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

  it('a swipe counts along the roll, either way, and not across it', () => {
    const axis = { x: 1, y: 0 };
    expect(alongAxis({ x: 0, y: 0 }, { x: 30, y: 40 }, axis)).toBe(30);
    expect(alongAxis({ x: 30, y: 0 }, { x: 0, y: 0 }, axis)).toBe(30);
    expect(alongAxis({ x: 0, y: 0 }, { x: 0, y: 50 }, axis)).toBe(0);
    expect(travelled({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });

  it('the wrap falls once enough bubbles are popped', () => {
    expect(bubblesDone(8, 11, 0.75)).toBe(false);
    expect(bubblesDone(9, 11, 0.75)).toBe(true);
    expect(bubblesDone(0, 0, 0.75)).toBe(false);
  });
});
