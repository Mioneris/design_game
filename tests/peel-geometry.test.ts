import { describe, expect, it } from 'vitest';
import { EraseGrid, insidePolygon } from '../src/domain/erase-grid';
import { HH, HW, GRID_N, WALL_HEIGHT } from '../src/presentation/iso';
import { bandsOf, clipBand, floorPolygon, wallPolygon } from '../src/presentation/peel-geometry';

const area = (poly: readonly [number, number][]): number => {
  let sum = 0;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length] as [number, number];
    sum += p[0] * q[1] - q[0] * p[1];
  });
  return Math.abs(sum) / 2;
};

describe('wall and floor polygons (from the T7 constants)', () => {
  it('the walls are parallelograms along their axis, the height of the wall', () => {
    expect(area(wallPolygon('L'))).toBeCloseTo(GRID_N * HW * WALL_HEIGHT);
    expect(area(wallPolygon('R'))).toBeCloseTo(GRID_N * HW * WALL_HEIGHT);
    const left = wallPolygon('L').map((p) => p[0]);
    const right = wallPolygon('R').map((p) => p[0]);
    expect(Math.max(...left)).toBe(0);
    expect(Math.min(...left)).toBe(-GRID_N * HW);
    expect(Math.min(...right)).toBe(0);
    expect(Math.max(...right)).toBe(GRID_N * HW);
  });

  it('the floor is the diamond of the grid', () => {
    const floor = floorPolygon();
    expect(area(floor)).toBeCloseTo(2 * GRID_N * HW * GRID_N * HH);
    expect(insidePolygon(floor, 0, GRID_N * HH)).toBe(true);
    expect(insidePolygon(floor, GRID_N * HW + 5, 0)).toBe(false);
  });
});

describe('bandsOf and clipBand', () => {
  const wall = wallPolygon('R');

  it('cuts the surface into bands from the top down that cover the frame', () => {
    const bands = bandsOf(wall, 4, -150, 90);
    expect(bands).toHaveLength(4);
    expect(bands[0]!.top).toBe(-150);
    expect(bands[3]!.bottom).toBe(90);
    for (let i = 1; i < bands.length; i++) expect(bands[i]!.top).toBe(bands[i - 1]!.bottom);
    expect(bands[1]!.top).toBeLessThan(bands[2]!.top);
  });

  it('the bands of a polygon add up to the polygon', () => {
    for (const poly of [wall, wallPolygon('L'), floorPolygon()]) {
      for (const count of [2, 4, 7]) {
        const bands = bandsOf(poly, count, -200, 200);
        const total = bands.reduce(
          (sum, b) => sum + area(clipBand(poly, b.top, b.bottom) as never),
          0,
        );
        expect(total).toBeCloseTo(area(poly as never), 3);
      }
    }
  });

  it('a band holds only points of the surface that lie in it', () => {
    const [first, , , last] = bandsOf(floorPolygon(), 4, 0, 200);
    const grid = new EraseGrid(clipBand(floorPolygon(), first!.top, first!.bottom));
    expect(grid.total).toBeGreaterThan(0);
    const lowest = clipBand(floorPolygon(), last!.top, last!.bottom);
    expect(Math.min(...lowest.map((p) => p[1]))).toBeGreaterThan(first!.bottom - 0.001);
  });

  it('a band outside the polygon is empty', () => {
    expect(clipBand(wall, 500, 600)).toEqual([]);
  });
});
