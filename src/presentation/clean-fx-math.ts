import type { Point } from '../domain/erase-grid';

/**
 * Numbers and geometry of the drawn cleaning effects (STYLE §16, Ф10.7b), apart from Phaser so
 * that they can be tested. The timings are the ones of the approved reference
 * (`prototypes/clean-fx.html`): a tile cracks in three stages, goes off with a "pop", throws
 * shards, a puff of dust and a glint.
 */

/** A 2x2 matrix in the screen px of the reference: x' = a x + c y, y' = b x + d y. */
export type Matrix = readonly [a: number, b: number, c: number, d: number];

export type Surface = 'L' | 'R' | 'floor';

/** STYLE §16.2: the matrices that lay a piece drawn flat onto a surface. */
export const WALL_LEFT: Matrix = [1, -0.5, 0, 1];
export const WALL_RIGHT: Matrix = [1, 0.5, 0, 1];
/** A torn end of a board whose teeth point towards +v (towards the near end of the row). */
export const FLOOR_END_NEAR: Matrix = [-0.894, 0.447, 1.43, 0.716];
/** The same with the teeth towards -v: the end of a section that goes away. */
export const FLOOR_END_FAR: Matrix = [0.894, -0.447, 1.43, 0.716];
/** A square tile of the floor of a bathroom: a 2:1 diamond (the art draws no variant of its own). */
export const FLOOR_TILE: Matrix = [0.707, 0.354, -0.707, 0.354];

export const surfaceMatrix = (surface: Surface): Matrix =>
  surface === 'L' ? WALL_LEFT : surface === 'R' ? WALL_RIGHT : FLOOR_TILE;

/**
 * How far a point of a plane-flat picture lies from the line it was laid on, by the slope of the
 * wall: the plane coordinate `y + shear * x` is what stays equal along a horizontal line of the
 * wall. A left wall rises to the right-hand side at 0.5, a right wall falls.
 */
export const wallShear = (surface: Surface): number =>
  surface === 'L' ? 0.5 : surface === 'R' ? -0.5 : 0;

export const applyMatrix = (m: Matrix, p: Point): Point => [
  m[0] * p[0] + m[2] * p[1],
  m[1] * p[0] + m[3] * p[1],
];

export function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[2] * m[1];
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det];
}

/** Where a point of the screen lies on the plane `m` lays pictures on (the inverse). */
export const toPlane = (m: Matrix, p: Point): Point => applyMatrix(invert(m), p);

/**
 * `m` as three steps a scene graph can do: turn by `inner`, stretch by (`scaleX`, `scaleY`), turn
 * by `outer`. Phaser has no skew, but containers nest: a container turned by `outer` holding one
 * scaled by (`scaleX`, `scaleY`) holding one turned by `inner` lays children on the plane. A
 * mirroring matrix gets a negative `scaleY`.
 */
export interface Decomposed {
  readonly outer: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly inner: number;
}

export function decompose(m: Matrix): Decomposed {
  const e = (m[0] + m[3]) / 2;
  const f = (m[0] - m[3]) / 2;
  const g = (m[1] + m[2]) / 2;
  const h = (m[1] - m[2]) / 2;
  const q = Math.hypot(e, h);
  const r = Math.hypot(f, g);
  const a1 = Math.atan2(g, f);
  const a2 = Math.atan2(h, e);
  return {
    outer: (a2 + a1) / 2,
    scaleX: q + r,
    scaleY: q - r,
    inner: (a2 - a1) / 2,
  };
}

// --- the pieces ---

const numbered = (name: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) => `${name}-${i + 1}`);
const lettered = (name: string, letters: string): string[] =>
  [...letters].map((letter) => `${name}-${letter}`);

/** Every drawn piece the effects use (STYLE §16.3): 17 of the bathroom's tile and 32 shared ones. */
export const FX_PIECES: readonly string[] = [
  ...numbered('tile-crack', 3),
  ...lettered('tile-shard', 'abcdef'),
  ...lettered('tile-pit', 'ab'),
  ...numbered('pop', 6),
  ...lettered('peel-edge', 'abc'),
  ...lettered('peel-backing', 'abc'),
  ...lettered('floor-edge', 'ab'),
  ...lettered('splinter', 'abcd'),
  ...lettered('scrap', 'abcdef'),
  ...lettered('plaster', 'abcd'),
  ...numbered('puff', 6),
  ...lettered('glint', 'abc'),
  'impact-ring',
];

/** Where a piece lives: the tile effects in the bathroom's atlas, the others in the shared `clean` one. */
export const fxRoomOf = (id: string): 'bathroom' | 'clean' =>
  /^(pop|tile)-/.test(id) ? 'bathroom' : 'clean';

// --- timings of the reference ---

/** A tile shows each crack stage this long, s; the three stages are `CRACK_S` in all. */
export const CRACK_STAGE_S = 0.09;
export const CRACK_S = 0.27;
/** A crack trembles a little, px, and grows a little (the pit that follows is a touch squashed). */
export const CRACK_SHAKE_PX = 0.8;
export const CRACK_GROW = 1.04;
export const PIT_SCALE: Point = [0.98, 0.9];
/** Frames of the "pop" and the "puff", and how long each is shown, s. */
export const POP_FRAMES = 6;
export const POP_FRAME_S = 0.042;
export const PUFF_FRAMES = 6;
export const PUFF_FRAME_S = 0.083;
/** A shard flies this long, s, and fades during the last part of it. */
export const SHARD_LIFE_S = 0.8;
export const SHARD_FADE_S = 0.22;
export const SHARD_GRAVITY = 380;
export const SHARD_SPEED: readonly [number, number] = [20, 50];
export const GLINT_S = 0.24;

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** The crack stage (1..3) of a tile `ageS` seconds after the finger touched it. */
export const crackStage = (ageS: number): 1 | 2 | 3 =>
  ageS < CRACK_STAGE_S ? 1 : ageS < 2 * CRACK_STAGE_S ? 2 : 3;

/** Sideways tremble of a cracking tile, px: it grows as the tile nears its break. */
export const crackShake = (ageS: number): number =>
  Math.sin(ageS * 110) * CRACK_SHAKE_PX * clamp01(ageS / CRACK_S);

/** Frame (1-based) of a picture that changes every `frameS` seconds; null once the last has gone. */
export function frameAt(ageS: number, frameS: number, frames: number): number | null {
  if (ageS < 0) return null;
  const n = Math.floor(ageS / frameS) + 1;
  return n > frames ? null : n;
}

/** 1 until the last `tail` seconds of `life`, then falling to 0. */
export const fadeOut = (ageS: number, life: number, tail: number): number =>
  ageS > life - tail ? clamp01(1 - (ageS - (life - tail)) / tail) : 1;

export interface Flight {
  /** Speed at the start, px/s. */
  readonly vx: number;
  readonly vy: number;
  /** Turn, degrees per second, and the angle at the start, degrees. */
  readonly spin: number;
  readonly angle: number;
}

export interface Pose {
  readonly dx: number;
  readonly dy: number;
  readonly angle: number;
  readonly alpha: number;
}

/** A thrown piece `ageS` seconds after the throw: it falls under `gravity` and fades at the end. */
export function flightAt(
  flight: Flight,
  ageS: number,
  gravity: number,
  life: number,
  tail: number,
): Pose | null {
  if (ageS < 0 || ageS > life) return null;
  return {
    dx: flight.vx * ageS,
    dy: flight.vy * ageS + 0.5 * gravity * ageS * ageS,
    angle: flight.angle + flight.spin * ageS,
    alpha: fadeOut(ageS, life, tail),
  };
}

/** A glint swells and shrinks: size and opacity follow one half wave. */
export function glintAt(ageS: number, life: number): number | null {
  if (ageS <= 0 || ageS >= life) return null;
  return Math.sin((Math.PI * ageS) / life);
}

/** The ease of a section of floor that slides off: slow start, ends fast (the `q^2` of the reference). */
export const slideEase = (q: number): number => clamp01(q) * clamp01(q);

// --- floor, section by section (reference "variant A") ---

/** A row of the floor breaks into this many sections, the one at the near end first. */
export const FLOOR_SECTIONS = 3;
/** A section trembles this long, s, before it lets go, then slides for `FLOOR_SLIDE_S`. */
export const FLOOR_TREMBLE_S = 0.25;
export const FLOOR_SLIDE_S = 0.75;
/** How far a section slides, px along the row, and how high it rises. */
export const FLOOR_SLIDE_PX = 30;
export const FLOOR_LIFT_PX = 5;

/** Where in a pull the section `i` (0 = near end) lets go, px: its third of the strip, scaled by the threshold. */
export const sectionBreakAt = (i: number, length: number, threshold: number): number =>
  length * threshold * ((i + 1) / FLOOR_SECTIONS);

/** How many sections a pull of `pull` px has broken. */
export function sectionsBroken(pull: number, length: number, threshold: number): number {
  let n = 0;
  while (n < FLOOR_SECTIONS && pull >= sectionBreakAt(n, length, threshold)) n++;
  return n;
}

export interface SectionPose {
  /** Along the row (towards its far end), px, and up, px. */
  readonly along: number;
  readonly lift: number;
  readonly alpha: number;
  /** Tremble along the row, px (before the section lets go). */
  readonly shake: number;
}

/** A section `ageS` seconds after it was broken off. */
export function sectionPose(ageS: number): SectionPose {
  if (ageS < FLOOR_TREMBLE_S) {
    return {
      along: 0,
      lift: 0,
      alpha: 1,
      shake: Math.sin(ageS * 130) * 0.7 * (ageS / FLOOR_TREMBLE_S),
    };
  }
  const q = clamp01((ageS - FLOOR_TREMBLE_S) / FLOOR_SLIDE_S);
  return {
    along: FLOOR_SLIDE_PX * slideEase(q),
    lift: Math.sin(Math.PI * Math.min(q * 1.6, 1)) * FLOOR_LIFT_PX,
    alpha: 1 - clamp01((q - 0.45) / 0.55),
    shake: 0,
  };
}

export const sectionDoneAfterS = (): number => FLOOR_TREMBLE_S + FLOOR_SLIDE_S;

/** The four corners of section `i` of a floor row (hit: near-left, far-left, far-right, near-right). */
export function sectionQuad(hit: readonly Point[], i: number): Point[] {
  const [nearL, farL, farR, nearR] = hit as [Point, Point, Point, Point];
  const at = (a: Point, b: Point, t: number): Point => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ];
  const t0 = i / FLOOR_SECTIONS;
  const t1 = (i + 1) / FLOOR_SECTIONS;
  return [at(nearL, farL, t0), at(nearL, farL, t1), at(nearR, farR, t1), at(nearR, farR, t0)];
}

// --- the budget of a frame ---

/**
 * What the effects may add in one frame and keep alive at once, so that a wave of 15 tiles does
 * not turn into a porridge of puffs (the sliders of the dev panel).
 */
export interface Budget {
  /** Pieces in the air at once (shards, scraps, splinters, plaster). */
  readonly maxBits: number;
  /** Puffs, pops and glints alive at once. */
  readonly maxClouds: number;
  /** New puffs, pops and glints in one frame. */
  readonly clouds: number;
}

export interface Counts {
  readonly bits: number;
  readonly clouds: number;
  /** Clouds already added in this frame. */
  readonly cloudsThisFrame: number;
}

export const mayAddBit = (c: Counts, b: Budget): boolean => c.bits < b.maxBits;
export const mayAddCloud = (c: Counts, b: Budget): boolean =>
  c.clouds < b.maxClouds && c.cloudsThisFrame < b.clouds;

/** A deterministic stand-in for "some tiles get a puff": the same tile, the same answer (T5). */
export function pickBy(index: number, share: number): boolean {
  // Knuth's multiplicative hash: spreads neighbouring tiles without a generator to carry around.
  const h = Math.imul(index + 1, 2654435761) >>> 0;
  return h / 4294967296 < share;
}

/** Spots for the lumps of plaster that stay on the backing: spread over the strip, never on a line. */
export function lumpSpots(
  count: number,
  width: number,
  length: number,
  rng: () => number,
): Point[] {
  return Array.from({ length: count }, (_, k) => [
    (rng() - 0.5) * width * 0.7,
    ((k + 0.3 + rng() * 0.5) / count) * length,
  ]);
}
