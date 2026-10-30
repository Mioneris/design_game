import { describe, expect, it } from 'vitest';
import { fitStainToFloor } from '../src/application/stain-fit';
import type { Point } from '../src/domain/erase-grid';

const cell = { hw: 26, hh: 13 };
const floor = { width: 6, height: 6 };
/** A 40 x 20 px blob hanging under its anchor. */
const blob: Point[] = [
  [-20, 0],
  [20, 0],
  [20, 20],
  [-20, 20],
];

describe('fitStainToFloor', () => {
  it('leaves a stain that already fits where it is', () => {
    expect(fitStainToFloor({ u: 3, v: 3 }, blob, floor, cell, 4)).toEqual({ u: 3, v: 3 });
  });

  it('moves a stain hanging over the back edges in', () => {
    const at = fitStainToFloor({ u: 0.2, v: 0.2 }, blob, floor, cell, 4);
    expect(at.u).toBeGreaterThan(0.2);
    expect(at.v).toBeGreaterThan(0.2);
  });

  it('moves a stain hanging over the front edges in', () => {
    const at = fitStainToFloor({ u: 5.9, v: 5.9 }, blob, floor, cell, 4);
    expect(at.u).toBeLessThan(5.9);
    expect(at.v).toBeLessThan(5.9);
  });

  it('keeps the margin to the edge', () => {
    const at = fitStainToFloor({ u: 0, v: 0 }, [[0, 0]], floor, cell, 4);
    const perCell = (2 * 26 * 13) / Math.hypot(26, 13);
    expect(at.u * perCell).toBeCloseTo(4);
  });

  it('puts a stain wider than the floor in the middle and ignores an empty polygon', () => {
    const huge: Point[] = [
      [-400, 0],
      [400, 0],
    ];
    expect(fitStainToFloor({ u: 1, v: 1 }, huge, floor, cell, 4).u).toBeCloseTo(3, 0);
    expect(fitStainToFloor({ u: 1, v: 2 }, [], floor, cell, 4)).toEqual({ u: 1, v: 2 });
  });
});
