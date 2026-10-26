/** T8: erase progress on a grid of control points, so it is never computed from pixels every frame. */
export type Point = [number, number];

export const GRID_CELLS = 16;

export function insidePolygon(polygon: Point[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i] as Point;
    const [xj, yj] = polygon[j] as Point;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export class EraseGrid {
  private readonly points: Point[] = [];
  private readonly cleared: boolean[] = [];
  private clearedCount = 0;

  /** `polygon` is the `hit` area of the asset; control points are the cell centres of its bounding box. */
  constructor(polygon: Point[], cells = GRID_CELLS) {
    const xs = polygon.map((p) => p[0]);
    const ys = polygon.map((p) => p[1]);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const stepX = (Math.max(...xs) - minX) / cells;
    const stepY = (Math.max(...ys) - minY) / cells;
    for (let row = 0; row < cells; row += 1) {
      for (let col = 0; col < cells; col += 1) {
        const x = minX + (col + 0.5) * stepX;
        const y = minY + (row + 0.5) * stepY;
        if (insidePolygon(polygon, x, y)) this.points.push([x, y]);
      }
    }
    // A sliver thinner than a cell has no centre inside; its vertices stand in for the control points.
    if (!this.points.length) this.points.push(...polygon);
    this.cleared = this.points.map(() => false);
  }

  get total(): number {
    return this.points.length;
  }

  get clearedPoints(): number {
    return this.clearedCount;
  }

  /** 0..1 */
  get progress(): number {
    return this.clearedCount / this.points.length;
  }

  /** Marks the points under a round brush; returns how many were newly cleared. */
  paint(x: number, y: number, radius: number): number {
    const r2 = radius * radius;
    let added = 0;
    this.points.forEach(([px, py], index) => {
      if (this.cleared[index]) return;
      if ((px - x) ** 2 + (py - y) ** 2 <= r2) {
        this.cleared[index] = true;
        added += 1;
      }
    });
    this.clearedCount += added;
    return added;
  }

  /** Brush dragged from one point to the next: stamps every half radius so no gap is skipped. */
  paintSegment(x0: number, y0: number, x1: number, y1: number, radius: number): number {
    const length = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(length / (radius / 2)));
    let added = 0;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      added += this.paint(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius);
    }
    return added;
  }

  reset(): void {
    this.cleared.fill(false);
    this.clearedCount = 0;
  }
}
