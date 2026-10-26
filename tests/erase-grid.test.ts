import { describe, expect, it } from 'vitest';
import { EraseGrid, GRID_CELLS, type Point } from '../src/domain/erase-grid';

const square: Point[] = [
  [0, 0],
  [32, 0],
  [32, 32],
  [0, 32],
];

describe('EraseGrid (T8)', () => {
  it('uses a 16 x 16 grid of control points', () => {
    expect(GRID_CELLS).toBe(16);
    expect(new EraseGrid(square).total).toBe(256);
  });

  it('counts only points inside the polygon', () => {
    const triangle: Point[] = [
      [0, 0],
      [32, 0],
      [0, 32],
    ];
    const total = new EraseGrid(triangle).total;
    expect(total).toBeGreaterThan(100);
    expect(total).toBeLessThan(160);
  });

  it('starts at zero and reaches one when the brush covers everything', () => {
    const grid = new EraseGrid(square);
    expect(grid.progress).toBe(0);
    grid.paint(16, 16, 40);
    expect(grid.progress).toBe(1);
    expect(grid.clearedPoints).toBe(256);
  });

  it('counts a point once however often the brush passes', () => {
    const grid = new EraseGrid(square);
    const first = grid.paint(8, 8, 5);
    expect(first).toBeGreaterThan(0);
    expect(grid.paint(8, 8, 5)).toBe(0);
  });

  it('leaves no gaps when the brush is dragged quickly', () => {
    const grid = new EraseGrid(square);
    grid.paintSegment(-10, 16, 42, 16, 4);
    // a 8 px wide band across the middle: 4 of 16 rows of 2 px steps
    expect(grid.progress).toBeCloseTo(4 / 16, 1);
  });

  it('survives a polygon thinner than one cell', () => {
    const sliver: Point[] = [
      [0, 0],
      [100, 0],
      [100, 0.01],
    ];
    const grid = new EraseGrid(sliver);
    expect(grid.total).toBeGreaterThan(0);
    grid.paint(100, 0, 5);
    expect(grid.progress).toBeGreaterThan(0);
  });

  it('resets', () => {
    const grid = new EraseGrid(square);
    grid.paint(16, 16, 40);
    grid.reset();
    expect(grid.progress).toBe(0);
  });
});
