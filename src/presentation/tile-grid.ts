import { insidePolygon, type Point } from '../domain/erase-grid';
import { wallShear } from './clean-fx-math';
import type { Box } from './peel-geometry';

/** One tile of a zone: its four corners (top-left, top-right, bottom-right, bottom-left) and its middle. */
export interface TileCell {
  readonly corners: readonly [Point, Point, Point, Point];
  readonly centre: Point;
}

/** The tiles of the wall art (`wall-*-old` of the bathroom): 13 px wide, 12 px high, in the wall's plane. */
export const WALL_TILE_W = 13;
export const WALL_TILE_H = 12;
/** The skirting under the first row of tiles, px: the first seam of the art lies this high above the floor. */
export const WALL_SKIRTING = 9;

const SAMPLES = [0.15, 0.5, 0.85];

const touches = (hit: readonly Point[], corners: readonly Point[]): boolean => {
  const [a, b, , d] = corners as [Point, Point, Point, Point];
  return SAMPLES.some((fx) =>
    SAMPLES.some((fy) => {
      // A point inside the (possibly sheared) cell: walk along its top edge, then down the left one.
      const x = a[0] + (b[0] - a[0]) * fx + (d[0] - a[0]) * fy;
      const y = a[1] + (b[1] - a[1]) * fx + (d[1] - a[1]) * fy;
      return insidePolygon(hit as [number, number][], x, y);
    }),
  );
};

/**
 * The tiles of a wall strip, on the grid of the art: columns every 13 px from the corner of the
 * room, rows every 12 px from the skirting up. A line across the wall is a line of the wall's
 * plane, so a cell is a sheared quad (the picture's tiles are too), and the sprites laid on it by
 * the matrix of the plane (STYLE §16.2) sit exactly on the picture. Points are against the anchor
 * of the surface.
 */
export function wallTileGrid(surface: 'L' | 'R', hit: readonly Point[]): TileCell[] {
  const shear = wallShear(surface);
  const xs = hit.map((p) => p[0]);
  const planeYs = hit.map((p) => p[1] + shear * p[0]);
  const firstColumn = Math.floor((Math.min(...xs) + 0.01) / WALL_TILE_W);
  const lastColumn = Math.ceil((Math.max(...xs) - 0.01) / WALL_TILE_W);
  const top = Math.min(...planeYs);
  // Row seams, bottom to top, in the plane's y: 0, -9, -21, -33, ... until the top of the strip.
  const seams = [0];
  for (let seam = -WALL_SKIRTING; ; seam -= WALL_TILE_H) {
    seams.push(seam);
    if (seam <= top) break;
  }
  const cells: TileCell[] = [];
  const at = (x: number, planeY: number): Point => [x, planeY - shear * x];
  for (let c = firstColumn; c < lastColumn; c++) {
    const x0 = c * WALL_TILE_W;
    const x1 = x0 + WALL_TILE_W;
    for (let r = 0; r + 1 < seams.length; r++) {
      const bottom = seams[r] as number;
      const upper = seams[r + 1] as number;
      const corners: [Point, Point, Point, Point] = [
        at(x0, upper),
        at(x1, upper),
        at(x1, bottom),
        at(x0, bottom),
      ];
      if (!touches(hit, corners)) continue;
      cells.push({
        corners,
        centre: at((x0 + x1) / 2, (bottom + upper) / 2),
      });
    }
  }
  return cells;
}

/** The tiles of the floor (or of any strip without a grid of its own): square cells over the box of its picture. */
export function boxTileGrid(hit: readonly Point[], rect: Box, size: number): TileCell[] {
  const cols = Math.max(1, Math.round((rect.right - rect.left) / size));
  const rows = Math.max(1, Math.round((rect.bottom - rect.top) / size));
  const w = (rect.right - rect.left) / cols;
  const h = (rect.bottom - rect.top) / rows;
  const cells: TileCell[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = rect.left + i * w;
      const y = rect.top + j * h;
      const corners: [Point, Point, Point, Point] = [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ];
      if (!touches(hit, corners)) continue;
      cells.push({ corners, centre: [x + w / 2, y + h / 2] });
    }
  }
  return cells;
}
