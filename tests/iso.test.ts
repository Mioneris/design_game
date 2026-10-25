import { describe, expect, it } from 'vitest';
import {
  HH,
  HW,
  ORIGIN_X,
  ORIGIN_Y,
  project,
  projectOffset,
  sortKey,
} from '../src/presentation/iso';

describe('isometry (T7)', () => {
  it('puts the grid corner at the origin', () => {
    expect(project(0, 0)).toEqual({ x: ORIGIN_X, y: ORIGIN_Y });
  });

  it('follows I(u, v, z) from STYLE §2', () => {
    expect(project(3, 1, 10)).toEqual({ x: 180 + 2 * HW, y: 268 + 4 * HH - 10 });
  });

  it('keeps the 2:1 ratio of a cell', () => {
    expect(HW / HH).toBe(2);
  });

  it('projects offsets without the origin', () => {
    const a = project(1.3, 0.12);
    const b = project(1.3 + 3.1, 0.12 + 1.2);
    const offset = projectOffset(3.1, 1.2);
    expect(offset.x).toBeCloseTo(b.x - a.x, 9);
    expect(offset.y).toBeCloseTo(b.y - a.y, 9);
  });

  it('sorts by the far corner of the footprint, as in the sofa meta', () => {
    expect(sortKey(1.3, 0.12, 3.1, 1.2)).toBeCloseTo(5.72, 5);
  });
});
