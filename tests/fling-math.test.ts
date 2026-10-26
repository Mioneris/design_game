import { describe, expect, it } from 'vitest';
import {
  clampTo,
  directionBetween,
  exitPoint,
  STILL,
  velocityOf,
} from '../src/presentation/fling-math';

describe('velocityOf', () => {
  it('is distance over time between the first and the last recent sample', () => {
    const v = velocityOf(
      [
        { x: 0, y: 0, t: 0 },
        { x: 30, y: 40, t: 50 },
      ],
      60,
    );
    expect(v.x).toBeCloseTo(600);
    expect(v.y).toBeCloseTo(800);
    expect(v.speed).toBeCloseTo(1000);
  });

  it('ignores samples older than the window', () => {
    const v = velocityOf(
      [
        { x: 0, y: 0, t: 0 },
        { x: 500, y: 0, t: 40 },
        { x: 510, y: 0, t: 260 },
        { x: 520, y: 0, t: 300 },
      ],
      310,
    );
    expect(v.x).toBeCloseTo(((520 - 510) / 40) * 1000);
  });

  it('is zero for a finger that rested before letting go, or with too few samples', () => {
    const moving = [
      { x: 0, y: 0, t: 0 },
      { x: 100, y: 0, t: 40 },
    ];
    expect(velocityOf(moving, 400)).toEqual(STILL);
    expect(velocityOf([moving[0]!], 10)).toEqual(STILL);
    expect(velocityOf([], 10)).toEqual(STILL);
  });

  it('gives the same speed whatever the pace of the samples', () => {
    const fine = Array.from({ length: 11 }, (_, i) => ({ x: i * 10, y: 0, t: i * 10 }));
    const coarse = [
      { x: 0, y: 0, t: 0 },
      { x: 100, y: 0, t: 100 },
    ];
    expect(velocityOf(fine, 105).speed).toBeCloseTo(velocityOf(coarse, 105).speed);
  });
});

describe('directionBetween, exitPoint, clampTo', () => {
  const frame = { left: 0, top: 0, right: 100, bottom: 100 };

  it('points from one place to another, or falls back', () => {
    expect(directionBetween({ x: 0, y: 0 }, { x: 0, y: 5 })).toEqual({ x: 0, y: 1 });
    expect(directionBetween({ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 0 })).toEqual({
      x: 1,
      y: 0,
    });
  });

  it('leaves the frame in the direction of the throw, past the margin', () => {
    const out = exitPoint({ x: 50, y: 50 }, { x: 1, y: 0 }, frame, 20);
    expect(out).toEqual({ x: 120, y: 50 });
    const diagonal = exitPoint({ x: 50, y: 50 }, { x: -Math.SQRT1_2, y: -Math.SQRT1_2 }, frame, 10);
    expect(diagonal.x).toBeCloseTo(-10);
    expect(diagonal.y).toBeCloseTo(-10);
  });

  it('does not go backwards for a piece already outside', () => {
    expect(exitPoint({ x: 150, y: 50 }, { x: 1, y: 0 }, frame, 0)).toEqual({ x: 150, y: 50 });
  });

  it('clamps into the rect', () => {
    expect(clampTo({ x: -5, y: 300 }, frame)).toEqual({ x: 0, y: 100 });
  });
});
