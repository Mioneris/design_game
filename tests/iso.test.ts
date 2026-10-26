import { describe, expect, it } from 'vitest';
import {
  HH,
  HW,
  ORIGIN_X,
  ORIGIN_Y,
  project,
  projectOffset,
  ROOM_BOUNDS,
  ROOM_OUTLINE,
  sortKey,
  unproject,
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

  it('unproject undoes project on the floor', () => {
    for (const [u, v] of [
      [0, 0],
      [1.8, 2.3],
      [5.9, 0.4],
    ] as const) {
      const at = project(u, v);
      const back = unproject(at.x, at.y);
      expect(back.u).toBeCloseTo(u, 9);
      expect(back.v).toBeCloseTo(v, 9);
    }
  });

  it('has a silhouette of the room that fits its bounds and touches all four sides', () => {
    const xs = ROOM_OUTLINE.map((p) => p.x);
    const ys = ROOM_OUTLINE.map((p) => p.y);
    expect(Math.min(...xs)).toBe(ROOM_BOUNDS.left);
    expect(Math.max(...xs)).toBe(ROOM_BOUNDS.right);
    expect(Math.min(...ys)).toBe(ROOM_BOUNDS.top);
    expect(Math.max(...ys)).toBe(ROOM_BOUNDS.bottom);
  });
});
