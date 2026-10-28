import type { Point } from '../domain/erase-grid';
import type { WallPlane } from '../domain/content';
import { wallShear, type Surface } from './clean-fx-math';
import { GRID_N, WALL_HEIGHT, projectOffset } from './iso';

/**
 * Where wallpaper and the floor can be peeled, from the isometric constants (T7) and not from the
 * art: the old wall and floor files have no `hit` polygon, and the art is not ours to change (T19).
 * All points are base px against the anchor of the surface (the corner (0, 0, 0) of the room).
 */

const at = (du: number, dv: number, z = 0): Point => {
  const p = projectOffset(du, dv, z);
  return [p.x, p.y];
};

/** The plane of a wall: left runs along v at u = 0, right along u at v = 0. Convex. */
export function wallPolygon(plane: WallPlane): Point[] {
  return plane === 'L'
    ? [at(0, 0, 0), at(0, GRID_N, 0), at(0, GRID_N, WALL_HEIGHT), at(0, 0, WALL_HEIGHT)]
    : [at(0, 0, 0), at(GRID_N, 0, 0), at(GRID_N, 0, WALL_HEIGHT), at(0, 0, WALL_HEIGHT)];
}

/** The floor of the room: the diamond of the grid. Convex. */
export function floorPolygon(): Point[] {
  return [at(0, 0), at(GRID_N, 0), at(GRID_N, GRID_N), at(0, GRID_N)];
}

/** The part of a convex polygon between two vertical lines. */
export function clipColumn(polygon: readonly Point[], left: number, right: number): Point[] {
  const turned = polygon.map((p): Point => [p[1], p[0]]);
  return clipBand(turned, left, right).map((p): Point => [p[1], p[0]]);
}

/** The part of a convex polygon between two horizontal lines (Sutherland-Hodgman, two cuts). */
export function clipBand(polygon: readonly Point[], top: number, bottom: number): Point[] {
  const cut = (points: Point[], inside: (p: Point) => boolean, edgeY: number): Point[] => {
    const out: Point[] = [];
    points.forEach((current, i) => {
      const previous = points[(i + points.length - 1) % points.length] as Point;
      if (inside(current) !== inside(previous)) {
        const t = (edgeY - previous[1]) / (current[1] - previous[1]);
        out.push([previous[0] + (current[0] - previous[0]) * t, edgeY]);
      }
      if (inside(current)) out.push(current);
    });
    return out;
  };
  return cut(
    cut([...polygon], (p) => p[1] >= top, top),
    (p) => p[1] <= bottom,
    bottom,
  );
}

/**
 * Seams of the old wall art: `wall-*-old` has a line at every quarter of the wall, so a wall is
 * four panels. The art is not ours to change (T19); a test reads the files and keeps this equal.
 */
export const WALL_PANELS = 4;

/** Rows of boards (and tiles) of the floor: one per cell along u, as the lines of `floor-old` run. */
export const FLOOR_ROWS = GRID_N;

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * One strip of a wall or the floor: where it lies, the box its render texture covers, the way it
 * is pulled (unit vector) and the corner the finger takes. All against the anchor of the surface.
 */
export interface PeelCut {
  readonly hit: Point[];
  readonly rect: Box;
  readonly dir: Point;
  readonly corner: Point;
  /** How far the strip reaches from the corner along `dir`. */
  readonly length: number;
  /** The surface the strip lies on: the matrix of its plane lays the drawn effects on it (STYLE §16.2). */
  readonly surface: Surface;
  /**
   * A line across the strip is a line of the plane, which on a wall slopes on the screen: how far
   * along the strip a point is, is `dx * dir.x + dy * dir.y + shear * dx` (0 on the floor).
   */
  readonly shear: number;
}

const lengthOf = (hit: readonly Point[], corner: Point, dir: Point, shear = 0): number =>
  Math.max(
    ...hit.map(
      (p) => (p[0] - corner[0]) * dir[0] + (p[1] - corner[1]) * dir[1] + shear * (p[0] - corner[0]),
    ),
  );

/**
 * A wall is cut along the seams of its wallpaper, strictly vertical: panels from the outer edge of
 * the room towards the corner, so a left wall peels from left to right and a right wall from right
 * to left. A strip is pulled down by its top corner on the outer side. The outer panels reach to
 * the frame, so no sliver of the picture lies outside every strip.
 */
export function wallCuts(plane: WallPlane, frame: Box): PeelCut[] {
  const polygon = wallPolygon(plane);
  const xs = polygon.map((p) => p[0]);
  const low = Math.min(...xs);
  const width = (Math.max(...xs) - low) / WALL_PANELS;
  const panels = Array.from({ length: WALL_PANELS }, (_, i) => ({
    left: i === 0 ? Math.min(frame.left, low) : low + i * width,
    right:
      i === WALL_PANELS - 1
        ? Math.max(frame.right, low + WALL_PANELS * width)
        : low + (i + 1) * width,
    seamLeft: low + i * width,
    seamRight: low + (i + 1) * width,
  }));
  const ordered = plane === 'L' ? panels : [...panels].reverse();
  const dir: Point = [0, 1];
  return ordered.map((panel) => {
    const hit = clipColumn(polygon, panel.seamLeft, panel.seamRight);
    const outer = plane === 'L' ? panel.seamLeft : panel.seamRight;
    const onOuter = hit.filter((p) => Math.abs(p[0] - outer) < 0.001);
    const corner = onOuter.reduce((best, p) => (p[1] < best[1] ? p : best), onOuter[0] as Point);
    return {
      hit,
      rect: { left: panel.left, top: frame.top, right: panel.right, bottom: frame.bottom },
      dir,
      corner,
      length: lengthOf(hit, corner, dir, wallShear(plane)),
      surface: plane,
      shear: wallShear(plane),
    };
  });
}

/**
 * The floor is cut along the lines of its boards: rows that run along v, from the row at the far
 * edge to the one at the near edge. A row is pulled from its left end up to the right, along the
 * boards, by the corner next to the row already peeled.
 */
export function floorCuts(): PeelCut[] {
  const far = at(0, 0);
  const near = at(0, GRID_N);
  const length = Math.hypot(far[0] - near[0], far[1] - near[1]);
  const dir: Point = [(far[0] - near[0]) / length, (far[1] - near[1]) / length];
  return Array.from({ length: FLOOR_ROWS }, (_, k) => {
    const hit: Point[] = [at(k, GRID_N), at(k, 0), at(k + 1, 0), at(k + 1, GRID_N)];
    const xs = hit.map((p) => p[0]);
    const ys = hit.map((p) => p[1]);
    const corner = at(k, GRID_N);
    return {
      hit,
      rect: {
        left: Math.min(...xs) - 2,
        top: Math.min(...ys) - 2,
        right: Math.max(...xs) + 2,
        bottom: Math.max(...ys) + 2,
      },
      dir,
      corner,
      length: lengthOf(hit, corner, dir),
      surface: 'floor',
      shear: 0,
    };
  });
}

/**
 * What of `box` lies outside a convex polygon grown by `grow`: a few convex pieces, to be erased
 * from a texture that holds more than its strip (the neighbours of a slanted floor row).
 */
export function outsidePieces(box: Box, polygon: readonly Point[], grow: number): Point[][] {
  const centre: Point = [
    polygon.reduce((sum, p) => sum + p[0], 0) / polygon.length,
    polygon.reduce((sum, p) => sum + p[1], 0) / polygon.length,
  ];
  const pieces: Point[][] = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length] as Point;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length === 0) return;
    // Normal of the edge, turned away from the centre.
    let nx = (b[1] - a[1]) / length;
    let ny = -(b[0] - a[0]) / length;
    if ((centre[0] - a[0]) * nx + (centre[1] - a[1]) * ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const offset = nx * a[0] + ny * a[1] + grow;
    const outside = (p: Point): number => nx * p[0] + ny * p[1] - offset;
    const corners: Point[] = [
      [box.left, box.top],
      [box.right, box.top],
      [box.right, box.bottom],
      [box.left, box.bottom],
    ];
    const piece: Point[] = [];
    corners.forEach((current, k) => {
      const previous = corners[(k + 3) % 4] as Point;
      const dc = outside(current);
      const dp = outside(previous);
      if (dc > 0 !== dp > 0) {
        const t = dp / (dp - dc);
        piece.push([
          previous[0] + (current[0] - previous[0]) * t,
          previous[1] + (current[1] - previous[1]) * t,
        ]);
      }
      if (dc > 0) piece.push(current);
    });
    if (piece.length >= 3) pieces.push(piece);
  });
  return pieces;
}
