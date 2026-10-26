import type { Point, Rect } from './camera-math';

/**
 * Pure geometry of the trash delivery area (Ф6.1): the delivery window minus the room's
 * silhouette. The silhouette is convex, so the yard around it splits into convex pieces by its
 * edges, and an inset (the area reaching into the room) is the same edges moved inwards.
 */

/** Points p with `nx * x + ny * y >= c` are on the room's side of an edge, pushed inwards by the inset. */
interface HalfPlane {
  readonly nx: number;
  readonly ny: number;
  readonly c: number;
}

/** Winding of a polygon in screen coordinates (y down): positive is clockwise. */
function signedArea(poly: readonly Point[]): number {
  let sum = 0;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length] as Point;
    sum += a.x * b.y - b.x * a.y;
  });
  return sum / 2;
}

/** One half-plane per edge, facing the inside, each moved `inset` px towards the middle. */
function insideOf(plate: readonly Point[], inset: number): HalfPlane[] {
  const clockwise = signedArea(plate) > 0;
  return plate.map((a, i) => {
    const b = plate[(i + 1) % plate.length] as Point;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    // Clockwise in screen space: the interior is on the right of the walking direction.
    const sign = clockwise ? 1 : -1;
    const nx = (-(b.y - a.y) / length) * sign;
    const ny = ((b.x - a.x) / length) * sign;
    return { nx, ny, c: nx * a.x + ny * a.y + inset };
  });
}

const sideOf = (plane: HalfPlane, p: Point): number => plane.nx * p.x + plane.ny * p.y - plane.c;

const contains = (rect: Rect, p: Point): boolean =>
  p.x >= rect.left && p.x <= rect.right && p.y >= rect.top && p.y <= rect.bottom;

/** Sutherland-Hodgman against one half-plane: keeps the inside (`keepInside`) or the outside. */
function clip(poly: readonly Point[], plane: HalfPlane, keepInside: boolean): Point[] {
  const out: Point[] = [];
  const sign = keepInside ? 1 : -1;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length] as Point;
    const da = sideOf(plane, a) * sign;
    const db = sideOf(plane, b) * sign;
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  });
  return out;
}

const rectPolygon = (r: Rect): Point[] => [
  { x: r.left, y: r.top },
  { x: r.right, y: r.top },
  { x: r.right, y: r.bottom },
  { x: r.left, y: r.bottom },
];

/** True when the point is in the delivery window and not in the (inset) room. */
export function inDeliveryArea(
  p: Point,
  window: Rect,
  plate: readonly Point[],
  inset: number,
): boolean {
  if (!contains(window, p)) return false;
  return insideOf(plate, inset).some((plane) => sideOf(plane, p) < 0);
}

/** The delivery area as convex pieces, for filling. */
export function deliveryPieces(window: Rect, plate: readonly Point[], inset: number): Point[][] {
  const planes = insideOf(plate, inset);
  const pieces: Point[][] = [];
  planes.forEach((plane, i) => {
    let piece = clip(rectPolygon(window), plane, false);
    for (const before of planes.slice(0, i)) piece = clip(piece, before, true);
    if (piece.length >= 3) pieces.push(piece);
  });
  return pieces;
}

/** The room's silhouette shrunk by the inset: the border of the area, as a closed polygon. */
export function shrunkPlate(plate: readonly Point[], inset: number): Point[] {
  let poly: Point[] = [...plate];
  for (const plane of insideOf(plate, inset)) poly = clip(poly, plane, true);
  return poly;
}

/** The part of segment a-b that lies in the rect, or null (Liang-Barsky). */
export function clipSegment(a: Point, b: Point, rect: Rect): [Point, Point] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const edges: [number, number][] = [
    [-dx, a.x - rect.left],
    [dx, rect.right - a.x],
    [-dy, a.y - rect.top],
    [dy, rect.bottom - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
  }
  if (t0 > t1) return null;
  return [
    { x: a.x + dx * t0, y: a.y + dy * t0 },
    { x: a.x + dx * t1, y: a.y + dy * t1 },
  ];
}

/** Dashes along the border of the area inside the window: [from, to] pairs. */
export function dashes(
  window: Rect,
  plate: readonly Point[],
  inset: number,
  dash: number,
  gap: number,
): [Point, Point][] {
  const border = shrunkPlate(plate, inset);
  const out: [Point, Point][] = [];
  border.forEach((a, i) => {
    const b = border[(i + 1) % border.length] as Point;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length === 0) return;
    for (let at = 0; at < length; at += dash + gap) {
      const from = { x: a.x + ((b.x - a.x) * at) / length, y: a.y + ((b.y - a.y) * at) / length };
      const end = Math.min(at + dash, length);
      const to = { x: a.x + ((b.x - a.x) * end) / length, y: a.y + ((b.y - a.y) * end) / length };
      const visible = clipSegment(from, to, window);
      if (visible) out.push(visible);
    }
  });
  return out;
}

/** Centre of a polygon's bounding box: where a delivered piece flies away from. */
export function centerOf(poly: readonly Point[]): Point {
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}
