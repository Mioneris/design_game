import { describe, expect, it } from 'vitest';
import { curlPoint, tornShare, type CurlSpec } from '../src/presentation/peel-curl';

const spec: CurlSpec = { dir: { x: 0.6, y: 0.8 }, origin: { x: 10, y: 20 }, radius: 12 };
const at = (s: number, across = 0) => ({
  x: spec.origin.x + spec.dir.x * s - spec.dir.y * across,
  y: spec.origin.y + spec.dir.y * s + spec.dir.x * across,
});
const along = (p: { x: number; y: number }) =>
  (p.x - spec.origin.x) * spec.dir.x + (p.y - spec.origin.y) * spec.dir.y;

describe('curlPoint on a wall: the fold follows the slope of the wall', () => {
  const sloped: CurlSpec = { dir: { x: 0, y: 1 }, origin: { x: 0, y: 0 }, radius: 10, shear: 0.5 };

  it('points on one sloped line are torn together or not at all', () => {
    // On a left wall a line of the plane rises 0.5 px for every px to the right.
    const a = curlPoint({ x: 0, y: 40 }, sloped, 40);
    const b = curlPoint({ x: 20, y: 30 }, sloped, 40);
    expect(a.torn).toBe(b.torn);
    // s = y + 0.5 x: both lie at 40, exactly on the fold, so neither is torn.
    expect(a.torn).toBe(false);
    expect(curlPoint({ x: 20, y: 29 }, sloped, 40).torn).toBe(true);
  });

  it('without a shear the fold is level on the screen', () => {
    const flat: CurlSpec = { ...sloped, shear: 0 };
    expect(curlPoint({ x: 20, y: 30 }, flat, 40).torn).toBe(true);
    expect(curlPoint({ x: 20, y: 41 }, flat, 40).torn).toBe(false);
  });
});

describe('curlPoint', () => {
  it('leaves the stuck part where it is', () => {
    const line = 50;
    const p = at(line + 5, 3);
    expect(curlPoint(p, spec, line)).toEqual({
      x: p.x,
      y: p.y,
      lift: 0,
      torn: false,
      turned: 0,
    });
  });

  it('does not move a flat sheet at all', () => {
    for (const s of [0, 10, 80]) {
      const p = at(s);
      expect(curlPoint(p, spec, 0)).toMatchObject({ x: p.x, y: p.y, lift: 0 });
    }
  });

  it('keeps the sheet whole: no jump at the curl line', () => {
    const line = 60;
    const before = curlPoint(at(line - 0.01), spec, line);
    const after = curlPoint(at(line + 0.01), spec, line);
    expect(Math.hypot(before.x - after.x, before.y - after.y)).toBeLessThan(0.1);
    expect(before.lift).toBeLessThan(0.01);
  });

  it('does not stretch the sheet: the length between near points is kept', () => {
    const line = 70;
    for (let s = 0; s < line; s += 2) {
      const a = curlPoint(at(s), spec, line);
      const b = curlPoint(at(s + 0.5), spec, line);
      const length = Math.hypot(b.x - a.x, b.y - a.y, b.lift - a.lift);
      // The lift is a height, the rest lies along the strip: the arc is the true length.
      expect(length).toBeGreaterThan(0.42);
      expect(length).toBeLessThan(0.58);
    }
  });

  it('rolls a long torn part into a scroll: it rises but does not hang out far past the roll', () => {
    const line = 120;
    let highest = 0;
    let furthest = 0;
    for (let s = 0; s < line; s += 1) {
      const p = curlPoint(at(s), spec, line);
      highest = Math.max(highest, p.lift);
      furthest = Math.max(furthest, Math.abs(along(p) - line));
      expect(p.torn).toBe(true);
    }
    expect(highest).toBeGreaterThan(spec.radius * 2);
    expect(highest).toBeLessThan(spec.radius * 3.5);
    expect(furthest).toBeLessThan(spec.radius * 3);
  });

  it('turns more the further the point is behind the roll', () => {
    const line = 90;
    let previous = 0;
    for (let s = line - 1; s >= 0; s -= 5) {
      const { turned } = curlPoint(at(s), spec, line);
      expect(turned).toBeGreaterThan(previous);
      previous = turned;
    }
  });

  it('keeps points across the strip on their own side', () => {
    const line = 60;
    const left = curlPoint(at(5, -8), spec, line);
    const right = curlPoint(at(5, 8), spec, line);
    const across = (p: { x: number; y: number }) =>
      (p.x - spec.origin.x) * -spec.dir.y + (p.y - spec.origin.y) * spec.dir.x;
    expect(across(left)).toBeCloseTo(-8, 5);
    expect(across(right)).toBeCloseTo(8, 5);
  });
});

describe('tornShare', () => {
  it('is the curl line as a share of the strip, clamped', () => {
    expect(tornShare(0, 100)).toBe(0);
    expect(tornShare(50, 100)).toBe(0.5);
    expect(tornShare(150, 100)).toBe(1);
  });
});
