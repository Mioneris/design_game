import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { insidePolygon } from '../src/domain/erase-grid';
import { HH, HW, GRID_N, WALL_HEIGHT } from '../src/presentation/iso';
import {
  FLOOR_ROWS,
  WALL_PANELS,
  floorCuts,
  floorPolygon,
  outsidePieces,
  wallCuts,
  wallPolygon,
} from '../src/presentation/peel-geometry';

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

describe('surfaces and slopes of the strips (STYLE §16.2)', () => {
  it('walls know their plane and the slope of their fold lines, the floor has none', () => {
    const left = wallCuts('L', { left: -159, top: -141, right: 3, bottom: 81 });
    const right = wallCuts('R', { left: -3, top: -141, right: 159, bottom: 81 });
    expect(left.every((c) => c.surface === 'L' && c.shear === 0.5)).toBe(true);
    expect(right.every((c) => c.surface === 'R' && c.shear === -0.5)).toBe(true);
    expect(floorCuts().every((c) => c.surface === 'floor' && c.shear === 0)).toBe(true);
  });

  it('a strip of wall reaches the height of the wall along its sloped fold lines', () => {
    for (const cut of wallCuts('L', { left: -159, top: -141, right: 3, bottom: 81 })) {
      expect(cut.length).toBeCloseTo(WALL_HEIGHT, 3);
    }
  });
});

describe('wallCuts: strictly vertical panels along the seams of the wallpaper', () => {
  const frame = { left: -159, top: -141, right: 3, bottom: 81 };
  const left = wallCuts('L', frame);
  const right = wallCuts('R', { left: -3, top: -141, right: 159, bottom: 81 });

  it('has a panel for every quarter of the wall, the outer one first', () => {
    expect(left).toHaveLength(WALL_PANELS);
    expect(left.map((c) => Math.min(...c.hit.map((p) => p[0])))).toEqual([-156, -117, -78, -39]);
    expect(right.map((c) => Math.max(...c.hit.map((p) => p[0])))).toEqual([156, 117, 78, 39]);
  });

  it('cuts along vertical lines only: the sides of every panel are vertical', () => {
    for (const cut of [...left, ...right]) {
      const xs = [...new Set(cut.hit.map((p) => Math.round(p[0] * 1000) / 1000))];
      expect(xs).toHaveLength(2);
      expect(Math.abs(xs[1]! - xs[0]!)).toBeCloseTo((GRID_N * HW) / WALL_PANELS);
    }
  });

  it('the panels add up to the wall and leave no sliver of the frame outside', () => {
    for (const [plane, cuts] of [
      ['L', left],
      ['R', right],
    ] as const) {
      const total = cuts.reduce((sum, c) => sum + area(c.hit), 0);
      expect(total).toBeCloseTo(area(wallPolygon(plane)), 3);
    }
    expect(Math.min(...left.map((c) => c.rect.left))).toBe(-159);
    expect(Math.max(...right.map((c) => c.rect.right))).toBe(159);
    for (let i = 1; i < left.length; i++) expect(left[i]!.rect.left).toBe(left[i - 1]!.rect.right);
  });

  it('is pulled down by the top corner on the outer side', () => {
    for (const cut of left) {
      expect(cut.dir).toEqual([0, 1]);
      expect(cut.corner[0]).toBe(Math.min(...cut.hit.map((p) => p[0])));
      expect(cut.corner[1]).toBe(
        Math.min(...cut.hit.filter((p) => p[0] === cut.corner[0]).map((p) => p[1])),
      );
      expect(cut.length).toBeCloseTo(WALL_HEIGHT);
    }
    for (const cut of right) expect(cut.corner[0]).toBe(Math.max(...cut.hit.map((p) => p[0])));
  });
});

describe('floorCuts: rows of boards along v', () => {
  const rows = floorCuts();

  it('has a row per cell, from the far edge to the near one, adding up to the floor', () => {
    expect(rows).toHaveLength(FLOOR_ROWS);
    expect(rows.reduce((sum, c) => sum + area(c.hit), 0)).toBeCloseTo(area(floorPolygon()), 3);
    const tops = rows.map((c) => Math.min(...c.hit.map((p) => p[1])));
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  });

  it('is pulled along the boards, left to right and up, from the near end', () => {
    for (const row of rows) {
      expect(row.dir[0]).toBeGreaterThan(0);
      expect(row.dir[1]).toBeLessThan(0);
      expect(Math.hypot(...row.dir)).toBeCloseTo(1);
      expect(row.length).toBeGreaterThanOrEqual(GRID_N * Math.hypot(HW, HH));
    }
  });
});

describe('outsidePieces', () => {
  it('covers the box minus the polygon', () => {
    const box = { left: 0, top: 0, right: 10, bottom: 10 };
    const polygon: [number, number][] = [
      [2, 2],
      [8, 2],
      [8, 8],
      [2, 8],
    ];
    const pieces = outsidePieces(box, polygon, 0);
    // The four half-planes overlap in the corners, so the pieces cover at least the ring.
    expect(pieces.reduce((sum, p) => sum + area(p as never), 0)).toBeGreaterThanOrEqual(100 - 36);
    for (const piece of pieces) {
      for (const [x, y] of piece) expect(x <= 2 || x >= 8 || y <= 2 || y >= 8).toBe(true);
    }
  });

  it('a polygon filling the box leaves nothing, and growing keeps the outline', () => {
    const box = { left: 0, top: 0, right: 10, bottom: 10 };
    const full: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ];
    expect(outsidePieces(box, full, 0)).toEqual([]);
    const small: [number, number][] = [
      [4, 4],
      [6, 4],
      [6, 6],
      [4, 6],
    ];
    const grown = outsidePieces(box, small, 1.5).flat();
    expect(
      grown.every(
        ([x, y]) =>
          x <= 4 - 1.5 + 1e-9 || x >= 6 + 1.5 - 1e-9 || y <= 4 - 1.5 + 1e-9 || y >= 6 + 1.5 - 1e-9,
      ),
    ).toBe(true);
  });

  it('keeps what lies inside a slanted row: no piece covers its centre', () => {
    const row = floorCuts()[2]!;
    const centre: [number, number] = [
      row.hit.reduce((s, p) => s + p[0], 0) / 4,
      row.hit.reduce((s, p) => s + p[1], 0) / 4,
    ];
    for (const piece of outsidePieces(row.rect, row.hit, 1.5)) {
      expect(insidePolygon(piece, centre[0], centre[1])).toBe(false);
    }
  });
});

describe('the cuts follow the lines of the art (T19: read, never changed)', () => {
  const read = (file: string): string => readFileSync(`art/src/${file}.svg`, 'utf8');

  it.each(['living', 'kitchen', 'bedroom', 'bathroom'])(
    'the old walls of %s have a seam at every quarter',
    (room) => {
      for (const side of ['left', 'right']) {
        const seams = [
          ...read(`${room}/wall-${side}-old`).matchAll(
            /<path d="M(-?[\d.]+) -?[\d.]+L(-?[\d.]+) -?[\d.]+"[^>]*stroke-width="1.2"/g,
          ),
        ]
          .filter((m) => m[1] === m[2])
          .map((m) => Math.abs(Number(m[1])))
          .sort((a, b) => a - b);
        expect(seams).toHaveLength(WALL_PANELS - 1);
        expect(seams).toEqual([39, 78, 117]);
      }
    },
  );

  it.each(['living', 'kitchen', 'bedroom'])(
    'the old floor of %s has a line between the rows',
    (room) => {
      const lines = [
        ...read(`${room}/floor-old`).matchAll(
          /<path d="M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)"[^>]*stroke-width="1.2"/g,
        ),
      ];
      expect(lines).toHaveLength(FLOOR_ROWS - 1);
    },
  );
});
