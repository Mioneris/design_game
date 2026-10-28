import type { Point } from '../domain/erase-grid';
import type { WallPlane } from '../domain/content';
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

export interface Band {
  readonly top: number;
  readonly bottom: number;
}

/**
 * `count` bands of equal height from the top of the polygon down, the first one at the top. The
 * outer edges are the frame's (`frameTop`, `frameBottom`), so no sliver of the picture is left
 * outside every band.
 */
export function bandsOf(
  polygon: readonly Point[],
  count: number,
  frameTop: number,
  frameBottom: number,
): Band[] {
  const ys = polygon.map((p) => p[1]);
  const top = Math.min(...ys);
  const height = (Math.max(...ys) - top) / count;
  return Array.from({ length: count }, (_, i) => ({
    top: i === 0 ? Math.min(frameTop, top) : top + i * height,
    bottom: i === count - 1 ? Math.max(frameBottom, top + count * height) : top + (i + 1) * height,
  }));
}
