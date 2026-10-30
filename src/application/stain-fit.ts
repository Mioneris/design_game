import type { Point } from '../domain/erase-grid';

/** Size of a floor cell on the screen: half-width and half-height of its diamond, px (T7). */
export interface CellPx {
  readonly hw: number;
  readonly hh: number;
}

export interface CellSpot {
  readonly u: number;
  readonly v: number;
}

/**
 * Moves a stain from its cell just far enough inward that its whole `hit` polygon (px against the
 * anchor) lies inside the floor, `marginPx` short of every edge. The floor is the square
 * [0, width] x [0, height] in cells, a convex diamond on the screen, so the corners of the polygon
 * decide. A stain that already fits stays where it is. The domain keeps the cell (T5, saves); this
 * is only where the picture is drawn.
 */
export function fitStainToFloor(
  spot: CellSpot,
  hit: readonly Point[],
  floor: { readonly width: number; readonly height: number },
  cell: CellPx,
  marginPx: number,
): CellSpot {
  if (hit.length === 0) return spot;
  // A screen offset (x, y) from the anchor is (y / hh + x / hw) / 2 cells in u and (y / hh - x / hw) / 2 in v.
  const du = hit.map(([x, y]) => (y / cell.hh + x / cell.hw) / 2);
  const dv = hit.map(([x, y]) => (y / cell.hh - x / cell.hw) / 2);
  // One cell along an axis is this far from the opposite edge, measured across the edge.
  const perCell = (2 * cell.hw * cell.hh) / Math.hypot(cell.hw, cell.hh);
  const margin = marginPx / perCell;
  return {
    u: clampInside(spot.u, du, floor.width, margin),
    v: clampInside(spot.v, dv, floor.height, margin),
  };
}

function clampInside(at: number, offsets: number[], size: number, margin: number): number {
  const low = margin - Math.min(...offsets);
  const high = size - margin - Math.max(...offsets);
  // A stain wider than the floor cannot fit; the middle is the least bad place.
  if (low > high) return (low + high) / 2;
  return Math.min(Math.max(at, low), high);
}
