import { describe, expect, it } from 'vitest';
import {
  fallAt,
  rollRadius,
  stepSpring,
  type FallSpec,
  type Spring,
} from '../src/presentation/peel-motion';

const settle = (
  target: number,
  hz: number,
  ratio: number,
  start: Spring = { position: 0, velocity: 0 },
) => {
  const spring = { ...start };
  let peak = spring.position;
  for (let i = 0; i < 120; i++) {
    stepSpring(spring, target, hz, ratio, 1 / 60);
    peak = Math.max(peak, spring.position);
  }
  return { spring, peak };
};

describe('stepSpring', () => {
  it('settles on the target and does not overshoot when critically damped', () => {
    const { spring, peak } = settle(100, 6, 1);
    expect(spring.position).toBeCloseTo(100, 1);
    expect(peak).toBeLessThanOrEqual(100.0001);
  });

  it('follows tighter at a higher rate', () => {
    const after = (hz: number): number => {
      const spring = { position: 0, velocity: 0 };
      for (let i = 0; i < 6; i++) stepSpring(spring, 100, hz, 1, 1 / 60);
      return spring.position;
    };
    expect(after(12)).toBeGreaterThan(after(4));
  });

  it('swings past the target a little when under-damped', () => {
    expect(settle(100, 6, 0.5).peak).toBeGreaterThan(100);
  });

  it('is the same however the time is cut up: a long frame does not blow it up', () => {
    const a = { position: 0, velocity: 0 };
    const b = { position: 0, velocity: 0 };
    stepSpring(a, 100, 8, 1, 0.5);
    for (let i = 0; i < 50; i++) stepSpring(b, 100, 8, 1, 0.01);
    expect(Number.isFinite(a.position)).toBe(true);
    expect(a.position).toBeCloseTo(b.position, 0);
  });
});

describe('fallAt', () => {
  const spec: FallSpec = { dir: { x: 0, y: 1 }, speed: 200, gravity: 2200, spin: 1.2, ms: 800 };

  it('starts where it was, solid', () => {
    expect(fallAt(spec, 0)).toEqual({ dx: 0, dy: 0, angle: 0, alpha: 1, done: false });
  });

  it('flies far down the screen: past the whole room', () => {
    const end = fallAt(spec, spec.ms);
    expect(end.dy).toBeGreaterThan(640 * 0.8);
    expect(end.done).toBe(true);
  });

  it('keeps falling the whole time and speeds up', () => {
    let previous = fallAt(spec, 0).dy;
    let gap = 0;
    for (let ms = 100; ms <= 800; ms += 100) {
      const now = fallAt(spec, ms).dy;
      expect(now - previous).toBeGreaterThan(gap);
      gap = now - previous;
      previous = now;
    }
  });

  it('fades out while it falls, never before the first third and never back up', () => {
    expect(fallAt(spec, spec.ms * 0.3).alpha).toBe(1);
    let previous = 1;
    for (let ms = 0; ms <= 800; ms += 50) {
      const { alpha } = fallAt(spec, ms);
      expect(alpha).toBeLessThanOrEqual(previous);
      previous = alpha;
    }
    expect(fallAt(spec, spec.ms).alpha).toBe(0);
  });
});

describe('rollRadius', () => {
  it('widens as the sheet comes off', () => {
    expect(rollRadius(9, 0)).toBe(9);
    expect(rollRadius(9, 100)).toBeGreaterThan(rollRadius(9, 20));
  });
});
