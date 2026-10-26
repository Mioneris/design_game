import { describe, expect, it } from 'vitest';
import {
  focusTransform,
  IDENTITY,
  lerpTransform,
  uiAlpha,
  veilAlpha,
  wrapDrift,
} from '../src/presentation/transition';

const screenOf = (t: { x: number; y: number; scale: number }, p: { x: number; y: number }) => ({
  x: t.x + p.x * t.scale,
  y: t.y + p.y * t.scale,
});

describe('focusTransform', () => {
  it('puts the target at the focus point', () => {
    const t = focusTransform({ x: 120, y: 290 }, { x: 180, y: 320 }, 3);
    expect(t.scale).toBe(3);
    expect(screenOf(t, { x: 120, y: 290 })).toEqual({ x: 180, y: 320 });
  });

  it('at scale 1 it only shifts', () => {
    expect(focusTransform({ x: 100, y: 100 }, { x: 150, y: 120 }, 1)).toEqual({
      x: 50,
      y: 20,
      scale: 1,
    });
  });
});

describe('lerpTransform', () => {
  const to = focusTransform({ x: 120, y: 290 }, { x: 180, y: 320 }, 3);

  it('starts and ends at the ends', () => {
    expect(lerpTransform(IDENTITY, to, 0)).toEqual(IDENTITY);
    expect(lerpTransform(IDENTITY, to, 1)).toEqual(to);
  });

  it('moves the target along a straight line to the focus point', () => {
    const target = { x: 120, y: 290 };
    for (const t of [0.25, 0.5, 0.8]) {
      const at = screenOf(lerpTransform(IDENTITY, to, t), target);
      expect(at.x).toBeCloseTo(target.x + (180 - target.x) * t);
      expect(at.y).toBeCloseTo(target.y + (320 - target.y) * t);
    }
  });
});

describe('veil and ui along a zoom', () => {
  it('the veil is clear until its start, then rises to opaque', () => {
    expect(veilAlpha(0, 0.55)).toBe(0);
    expect(veilAlpha(0.55, 0.55)).toBe(0);
    expect(veilAlpha(0.775, 0.55)).toBeCloseTo(0.5);
    expect(veilAlpha(1, 0.55)).toBe(1);
  });

  it('a veil that starts at the very end is opaque only there', () => {
    expect(veilAlpha(0.99, 1)).toBe(0);
    expect(veilAlpha(1, 1)).toBe(1);
  });

  it('the ui fades out within the first third', () => {
    expect(uiAlpha(0)).toBe(1);
    expect(uiAlpha(1 / 6)).toBeCloseTo(0.5);
    expect(uiAlpha(0.5)).toBe(0);
    expect(uiAlpha(1)).toBe(0);
  });
});

describe('wrapDrift', () => {
  it('leaves a cloud alone inside the range and wraps it round the edges', () => {
    expect(wrapDrift(50, -60, 420)).toBe(50);
    expect(wrapDrift(430, -60, 420)).toBe(-50);
    expect(wrapDrift(-70, -60, 420)).toBe(410);
    expect(wrapDrift(10, 5, 5)).toBe(10);
  });
});
