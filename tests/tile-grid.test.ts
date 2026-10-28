import { insidePolygon } from '../src/domain/erase-grid';
import { describe, expect, it } from 'vitest';
import { wallShear } from '../src/presentation/clean-fx-math';
import { wallCuts } from '../src/presentation/peel-geometry';
import { floorCuts } from '../src/presentation/peel-geometry';
import { floorCellGrid, wallTileGrid } from '../src/presentation/tile-grid';

const frame = { left: -159, top: -141, right: 3, bottom: 81 };

describe('wallTileGrid: the grid of the wall art', () => {
  const left = wallCuts('L', frame);
  const right = wallCuts('R', { left: -3, top: -141, right: 159, bottom: 81 });

  it('a panel of 39 px is three columns of tiles', () => {
    for (const cut of [...left, ...right]) {
      const cells = wallTileGrid(cut.surface as 'L' | 'R', cut.hit);
      const columns = new Set(cells.map((c) => Math.round(c.centre[0] / 13)));
      expect(columns.size).toBe(3);
    }
  });

  it('cell edges lie on the seams of the art: columns every 13 px', () => {
    const cells = wallTileGrid('L', left[0]!.hit);
    for (const cell of cells) {
      expect(Math.abs(cell.corners[0][0]) % 13).toBeCloseTo(0, 6);
      expect(cell.corners[1][0] - cell.corners[0][0]).toBeCloseTo(13, 6);
    }
  });

  it('rows are 12 px high in the plane, above a skirting of 9 px', () => {
    const cells = wallTileGrid('L', left[0]!.hit);
    const shear = wallShear('L');
    const planeY = (p: readonly [number, number]): number => p[1] + shear * p[0];
    const heights = new Set(
      cells.map((c) => Math.round(planeY(c.corners[3]) - planeY(c.corners[0]))),
    );
    expect(heights).toEqual(new Set([9, 12]));
    // The lowest row is the skirting: its bottom edge lies on the floor line of the wall.
    const lowest = Math.max(...cells.map((c) => planeY(c.corners[3])));
    expect(lowest).toBeCloseTo(0, 6);
  });

  it('a cell is sheared like the wall: the top edge falls by the slope of the wall', () => {
    const cell = wallTileGrid('L', left[0]!.hit)[0]!;
    const dx = cell.corners[1][0] - cell.corners[0][0];
    const dy = cell.corners[1][1] - cell.corners[0][1];
    expect(dy / dx).toBeCloseTo(-0.5, 6);
    const mirrored = wallTileGrid('R', right[0]!.hit)[0]!;
    expect(
      (mirrored.corners[1][1] - mirrored.corners[0][1]) /
        (mirrored.corners[1][0] - mirrored.corners[0][0]),
    ).toBeCloseTo(0.5, 6);
  });

  it('the cells cover the whole panel, none lies outside it', () => {
    const cut = left[1]!;
    const cells = wallTileGrid('L', cut.hit);
    const xs = cut.hit.map((p) => p[0]);
    for (const cell of cells) {
      expect(cell.centre[0]).toBeGreaterThan(Math.min(...xs));
      expect(cell.centre[0]).toBeLessThan(Math.max(...xs));
    }
    expect(cells.length).toBeGreaterThanOrEqual(3 * 10);
  });
});

describe('floorCellGrid: the pieces of a row of the floor', () => {
  const rows = floorCuts();

  it('a row is one piece per cell of the grid, from the far end to the near one', () => {
    const cells = floorCellGrid(2);
    expect(cells).toHaveLength(6);
    for (let j = 1; j < cells.length; j++) {
      // The next piece lies nearer the viewer: lower on the screen.
      expect(cells[j]!.centre[1]).toBeGreaterThan(cells[j - 1]!.centre[1]);
    }
  });

  it('the pieces of a row lie inside the strip of the row', () => {
    for (const [k, cut] of rows.entries()) {
      for (const cell of floorCellGrid(k)) {
        expect(insidePolygon(cut.hit as [number, number][], cell.centre[0], cell.centre[1])).toBe(
          true,
        );
      }
    }
  });
});
