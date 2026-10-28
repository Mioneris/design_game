import { describe, expect, it } from 'vitest';
import {
  CRACK_S,
  FLOOR_END_FAR,
  FLOOR_END_NEAR,
  FLOOR_SECTIONS,
  FLOOR_TILE,
  WALL_LEFT,
  WALL_RIGHT,
  applyMatrix,
  crackShake,
  crackStage,
  decompose,
  fadeOut,
  flightAt,
  frameAt,
  glintAt,
  invert,
  mayAddBit,
  mayAddCloud,
  pickBy,
  sectionBreakAt,
  sectionPose,
  sectionQuad,
  sectionsBroken,
  toPlane,
  wallShear,
  type Matrix,
} from '../src/presentation/clean-fx-math';

/** What the three nested containers do to a point: turn by inner, stretch, turn by outer. */
function nested(m: Matrix, p: [number, number]): [number, number] {
  const { outer, scaleX, scaleY, inner } = decompose(m);
  const turn = (a: number, [x, y]: [number, number]): [number, number] => [
    x * Math.cos(a) - y * Math.sin(a),
    x * Math.sin(a) + y * Math.cos(a),
  ];
  const [sx, sy] = turn(inner, p);
  return turn(outer, [sx * scaleX, sy * scaleY]);
}

describe('decompose: three nested containers lay a picture on a plane', () => {
  const planes: [string, Matrix][] = [
    ['left wall', WALL_LEFT],
    ['right wall', WALL_RIGHT],
    ['floor, teeth to the near end', FLOOR_END_NEAR],
    ['floor, teeth to the far end', FLOOR_END_FAR],
    ['floor tile', FLOOR_TILE],
  ];
  for (const [name, m] of planes) {
    it(`${name}: the steps give the same point as the matrix`, () => {
      for (const p of [
        [1, 0],
        [0, 1],
        [7, -3],
        [-12, 20],
      ] as [number, number][]) {
        const want = applyMatrix(m, p);
        const got = nested(m, p);
        expect(got[0]).toBeCloseTo(want[0], 6);
        expect(got[1]).toBeCloseTo(want[1], 6);
      }
    });
  }

  it('a mirroring matrix gets one negative scale', () => {
    const d = decompose(FLOOR_END_NEAR);
    expect(d.scaleX * d.scaleY).toBeLessThan(0);
  });
});

describe('invert and toPlane', () => {
  it('toPlane undoes the matrix', () => {
    for (const m of [WALL_LEFT, WALL_RIGHT, FLOOR_END_NEAR, FLOOR_TILE]) {
      const p: [number, number] = [13, -21];
      const back = toPlane(m, applyMatrix(m, p));
      expect(back[0]).toBeCloseTo(p[0], 6);
      expect(back[1]).toBeCloseTo(p[1], 6);
    }
  });

  it('invert of the wall matrix shears back by the slope of the wall', () => {
    expect(invert(WALL_LEFT)).toEqual([1, 0.5, -0, 1]);
  });

  it('the shear of a wall is the slope its horizontal lines have on the screen', () => {
    // On the left wall a line horizontal in the plane falls 0.5 px per px to the left.
    const [x, y] = applyMatrix(WALL_LEFT, [10, 0]);
    expect(y / x).toBeCloseTo(-wallShear('L'), 9);
    const [rx, ry] = applyMatrix(WALL_RIGHT, [10, 0]);
    expect(ry / rx).toBeCloseTo(-wallShear('R'), 9);
    expect(wallShear('floor')).toBe(0);
  });
});

describe('the stages of a tile', () => {
  it('cracks in three stages of 0.09 s', () => {
    expect([0, 0.089, 0.09, 0.179, 0.18, 0.26].map(crackStage)).toEqual([1, 1, 2, 2, 3, 3]);
  });

  it('trembles more as it nears the break, and not at all at the start', () => {
    expect(crackShake(0)).toBe(0);
    expect(Math.abs(crackShake(CRACK_S))).toBeLessThanOrEqual(0.8);
  });

  it('frames of the pop change every 0.042 s and end after six', () => {
    expect(frameAt(0, 0.042, 6)).toBe(1);
    expect(frameAt(0.043, 0.042, 6)).toBe(2);
    expect(frameAt(0.251, 0.042, 6)).toBe(6);
    expect(frameAt(0.253, 0.042, 6)).toBeNull();
    expect(frameAt(-0.1, 0.042, 6)).toBeNull();
  });

  it('a glint swells to its middle and is gone at the end', () => {
    expect(glintAt(0, 0.24)).toBeNull();
    expect(glintAt(0.12, 0.24)).toBeCloseTo(1, 9);
    expect(glintAt(0.24, 0.24)).toBeNull();
  });
});

describe('flightAt', () => {
  const flight = { vx: 30, vy: -40, spin: 100, angle: 10 };

  it('starts at the throw and falls under gravity', () => {
    expect(flightAt(flight, 0, 380, 0.8, 0.22)).toEqual({ dx: 0, dy: 0, angle: 10, alpha: 1 });
    const later = flightAt(flight, 0.5, 380, 0.8, 0.22);
    expect(later?.dx).toBeCloseTo(15, 9);
    expect(later?.dy).toBeCloseTo(-40 * 0.5 + 0.5 * 380 * 0.25, 9);
  });

  it('is gone after its life, and fades during the last 0.22 s', () => {
    expect(flightAt(flight, 0.81, 380, 0.8, 0.22)).toBeNull();
    expect(flightAt(flight, 0.5, 380, 0.8, 0.22)?.alpha).toBe(1);
    expect(flightAt(flight, 0.69, 380, 0.8, 0.22)?.alpha).toBeCloseTo(0.5, 6);
    expect(fadeOut(0.8, 0.8, 0.22)).toBeCloseTo(0, 9);
  });
});

describe('floor sections (variant A)', () => {
  const length = 150;

  it('section i lets go at its third of the strip, scaled by the threshold', () => {
    expect(sectionBreakAt(0, length, 0.85)).toBeCloseTo(42.5, 9);
    expect(sectionBreakAt(1, length, 0.85)).toBeCloseTo(85, 9);
    expect(sectionBreakAt(2, length, 0.85)).toBeCloseTo(127.5, 9);
  });

  it('counts the sections a pull has broken, never more than there are', () => {
    expect(sectionsBroken(0, length, 0.85)).toBe(0);
    expect(sectionsBroken(42.5, length, 0.85)).toBe(1);
    expect(sectionsBroken(100, length, 0.85)).toBe(2);
    expect(sectionsBroken(999, length, 0.85)).toBe(FLOOR_SECTIONS);
  });

  it('a section trembles, then slides along the row and goes', () => {
    expect(sectionPose(0.1).along).toBe(0);
    expect(sectionPose(0.1).shake).not.toBe(0);
    const mid = sectionPose(0.25 + 0.375);
    expect(mid.along).toBeGreaterThan(0);
    expect(mid.lift).toBeGreaterThan(0);
    const end = sectionPose(1.1);
    expect(end.along).toBeCloseTo(30, 9);
    expect(end.alpha).toBe(0);
  });

  it('cuts a row into three quads that follow one another from the near end', () => {
    const hit: [number, number][] = [
      [0, 90],
      [60, 30],
      [90, 45],
      [30, 105],
    ];
    const a = sectionQuad(hit, 0);
    const c = sectionQuad(hit, 2);
    expect(a[0]).toEqual([0, 90]);
    expect(a[3]).toEqual([30, 105]);
    expect(c[1]).toEqual([60, 30]);
    expect(c[2]).toEqual([90, 45]);
    expect(sectionQuad(hit, 0)[1]).toEqual(sectionQuad(hit, 1)[0]);
  });
});

describe('the budget of a frame', () => {
  const budget = { maxBits: 10, maxClouds: 4, clouds: 2 };

  it('stops adding pieces when too many are in the air', () => {
    expect(mayAddBit({ bits: 9, clouds: 0, cloudsThisFrame: 0 }, budget)).toBe(true);
    expect(mayAddBit({ bits: 10, clouds: 0, cloudsThisFrame: 0 }, budget)).toBe(false);
  });

  it('stops adding clouds past the live cap and past the cap of one frame', () => {
    expect(mayAddCloud({ bits: 0, clouds: 3, cloudsThisFrame: 1 }, budget)).toBe(true);
    expect(mayAddCloud({ bits: 0, clouds: 4, cloudsThisFrame: 0 }, budget)).toBe(false);
    expect(mayAddCloud({ bits: 0, clouds: 0, cloudsThisFrame: 2 }, budget)).toBe(false);
  });

  it('picks the same tiles every time, about the share asked for', () => {
    const picked = Array.from({ length: 1000 }, (_, i) => pickBy(i, 0.4)).filter(Boolean).length;
    expect(picked).toBeGreaterThan(330);
    expect(picked).toBeLessThan(470);
    expect(pickBy(17, 0.4)).toBe(pickBy(17, 0.4));
    expect(pickBy(5, 0)).toBe(false);
    expect(pickBy(5, 1)).toBe(true);
  });
});
