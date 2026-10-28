/**
 * The sheet of wallpaper curling off the wall as a finger pulls its corner (Ф10.6.4). Pure
 * geometry, no Phaser: the strip is a grid of vertices, `curlPoint` says where each one goes.
 *
 * The strip lies along a unit direction `dir`; `s` is a point's distance from the corner the
 * finger took, along `dir`. The roll sits where the finger is (`line`): the part of the sheet
 * still stuck to the wall (`s >= line`) stays put, the part already torn off wraps a roll of
 * radius `radius` at the line, turn after turn. The sheet does not stretch: a point `a` of arc
 * length before the line is `a` of arc length along the roll.
 */
export interface Vec {
  readonly x: number;
  readonly y: number;
}

export interface CurlSpec {
  /** Unit vector along the strip, from the corner the finger holds towards the far end. */
  readonly dir: Vec;
  /** Where the corner lies on the wall. */
  readonly origin: Vec;
  /** Radius of the roll, base px. */
  readonly radius: number;
  /**
   * The fold of a strip on a wall follows the wall: a line across it is a line of the wall's plane,
   * which slopes on the screen. `s` then grows by `shear` for each px a point lies to the right of
   * the corner (0 for a floor or a wall drawn flat).
   */
  readonly shear?: number;
}

/** Where a point of the flat strip goes: its place on the wall plus a lift off the wall. */
export interface Curled {
  readonly x: number;
  readonly y: number;
  /** Height above the wall, base px; 0 for a point that is still stuck. */
  readonly lift: number;
  /** The point is on the torn-off part (the back of the sheet is seen). */
  readonly torn: boolean;
  /** How far round the roll the point is, rad: 0 on the wall, 2 PI for one full turn, and on. */
  readonly turned: number;
}

/** How much wider each turn of the roll is than the one before, as a share of the radius per full turn. */
const GROWTH_PER_TURN = 0.3;

/**
 * Turn of the roll (rad) reached by `arc` px of sheet: the roll is a spiral whose radius grows a
 * little with every turn, so a long torn part is a compact scroll and not a flap hanging out
 * over the floor. The arc length is `radius * turn + growth * turn^2 / 2`.
 */
export function turnOf(arc: number, radius: number): number {
  const growth = (radius * GROWTH_PER_TURN) / (2 * Math.PI);
  return (-radius + Math.sqrt(radius * radius + 2 * growth * arc)) / growth;
}

/** How far along the strip a point is: its distance from the corner along `dir`, and the slope of the wall. */
export const alongOf = (p: Vec, spec: Pick<CurlSpec, 'dir' | 'origin' | 'shear'>): number =>
  (p.x - spec.origin.x) * spec.dir.x +
  (p.y - spec.origin.y) * spec.dir.y +
  (spec.shear ?? 0) * (p.x - spec.origin.x);

export function curlPoint(p: Vec, spec: CurlSpec, line: number): Curled {
  const { dir, radius } = spec;
  const s = alongOf(p, spec);
  if (s >= line) return { x: p.x, y: p.y, lift: 0, torn: false, turned: 0 };
  const turned = turnOf(line - s, radius);
  const wide = radius * (1 + (GROWTH_PER_TURN * turned) / (2 * Math.PI));
  const along = line - wide * Math.sin(turned);
  return {
    x: p.x + dir.x * (along - s),
    y: p.y + dir.y * (along - s),
    lift: wide * (1 - Math.cos(turned)),
    torn: true,
    turned,
  };
}

/** How far along the strip the roll is, 0..1 of `length`: the share of the sheet that is torn off. */
export const tornShare = (line: number, length: number): number =>
  Math.min(1, Math.max(0, line / length));
