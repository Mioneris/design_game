/** T7: the single source of isometric constants; values come from art/STYLE.md §2. */
export const HW = 26;
export const HH = 13;
/** The room is a slab of GRID_N x GRID_N cells. */
export const GRID_N = 6;
/** Screen point of the grid corner (u, v) = (0, 0) in the 360 x 640 base. */
export const ORIGIN_X = 180;
export const ORIGIN_Y = 268;
export const WALL_HEIGHT = 138;
export const SLAB_HEIGHT = 18;
/** Thickness of the wall's top edge, in cells. */
export const WALL_THICKNESS = 0.32;
/** Pixels along a wall that make one cell. */
export const WALL_PX_PER_CELL = 40;

export interface ScreenPoint {
  x: number;
  y: number;
}

/** I(u, v, z): u grows right-down, v left-down, z is height in pixels. */
export function project(u: number, v: number, z = 0): ScreenPoint {
  return { x: ORIGIN_X + (u - v) * HW, y: ORIGIN_Y + (u + v) * HH - z };
}

/** Same projection relative to the corner: where (u, v, z) lands against an asset anchor at (0, 0, 0). */
export function projectOffset(du: number, dv: number, z = 0): ScreenPoint {
  return { x: (du - dv) * HW, y: (du + dv) * HH - z };
}

/** Depth order of objects: the far corner of the footprint (u + du) + (v + dv); ties are broken by z. */
export function sortKey(u: number, v: number, du: number, dv: number): number {
  return u + du + (v + dv);
}

/**
 * The room's outline in the 360 x 640 base, from the back corner up the wall to the front of the
 * slab; the room camera never shows past it.
 */
export const ROOM_BOUNDS = {
  left: ORIGIN_X - GRID_N * HW,
  top: ORIGIN_Y - WALL_HEIGHT,
  right: ORIGIN_X + GRID_N * HW,
  bottom: ORIGIN_Y + 2 * GRID_N * HH + SLAB_HEIGHT,
} as const;

/**
 * Silhouette of the whole room (walls and slab) in the 360 x 640 base, clockwise from the top of
 * the left wall: what lies outside it is the yard. Convex.
 */
export const ROOM_OUTLINE: readonly ScreenPoint[] = [
  { x: ORIGIN_X - GRID_N * HW, y: ORIGIN_Y + GRID_N * HH - WALL_HEIGHT },
  { x: ORIGIN_X, y: ORIGIN_Y - WALL_HEIGHT },
  { x: ORIGIN_X + GRID_N * HW, y: ORIGIN_Y + GRID_N * HH - WALL_HEIGHT },
  { x: ORIGIN_X + GRID_N * HW, y: ORIGIN_Y + GRID_N * HH + SLAB_HEIGHT },
  { x: ORIGIN_X, y: ORIGIN_Y + 2 * GRID_N * HH + SLAB_HEIGHT },
  { x: ORIGIN_X - GRID_N * HW, y: ORIGIN_Y + GRID_N * HH + SLAB_HEIGHT },
];

/** Whether a cell lies on the room's floor: a piece put down off it is out of the room. */
export function onFloor(cell: { u: number; v: number }): boolean {
  return cell.u >= 0 && cell.v >= 0 && cell.u <= GRID_N && cell.v <= GRID_N;
}

/** Inverse of `project` on the floor (z = 0): the cell coordinates under a screen point. */
export function unproject(x: number, y: number): { u: number; v: number } {
  const sum = (y - ORIGIN_Y) / HH;
  const diff = (x - ORIGIN_X) / HW;
  return { u: (sum + diff) / 2, v: (sum - diff) / 2 };
}
