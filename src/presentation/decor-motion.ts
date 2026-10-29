import type { FeelSettings } from '../application/feel';
import type { DecorMove } from '../application/hub-layout';

/** What a decor piece looks like at a moment of its cycle, against its place at rest (STYLE §17.5). */
export interface Pose {
  readonly dx: number;
  readonly dy: number;
  /** Degrees. */
  readonly rotation: number;
  /** Multipliers of the piece's own scale. */
  readonly sx: number;
  readonly sy: number;
  readonly alpha: number;
}

const REST: Pose = { dx: 0, dy: 0, rotation: 0, sx: 1, sy: 1, alpha: 1 };

/** The feel numbers the motions read (the sliders of the dev panel, `theme*` of feel.json). */
export interface MotionParams {
  readonly driftMs: number;
  readonly driftPx: number;
  readonly twinkleMs: number;
  readonly pulseMs: number;
  readonly pulseShare: number;
  readonly batMs: number;
  readonly batPx: number;
  readonly ghostMs: number;
  readonly hopMs: number;
  readonly hopPx: number;
  readonly swayMs: number;
  readonly swayDeg: number;
  readonly floatMs: number;
  readonly floatPx: number;
  readonly meteorMs: number;
  readonly flakeMs: number;
  readonly petalMs: number;
}

export function motionParams(feel: FeelSettings): MotionParams {
  return {
    driftMs: feel.get('themeDriftMs'),
    driftPx: feel.get('themeDriftPx'),
    twinkleMs: feel.get('themeTwinkleMs'),
    pulseMs: feel.get('themePulseMs'),
    pulseShare: feel.get('themePulseShare'),
    batMs: feel.get('themeBatMs'),
    batPx: feel.get('themeBatPx'),
    ghostMs: feel.get('themeGhostMs'),
    hopMs: feel.get('themeHopMs'),
    hopPx: feel.get('themeHopPx'),
    swayMs: feel.get('themeSwayMs'),
    swayDeg: feel.get('themeSwayDeg'),
    floatMs: feel.get('themeFloatMs'),
    floatPx: feel.get('themeFloatPx'),
    meteorMs: feel.get('themeMeteorMs'),
    flakeMs: feel.get('themeFlakeMs'),
    petalMs: feel.get('themePetalMs'),
  };
}

/** Length of one cycle of a move, ms. */
export function periodOf(move: DecorMove, p: MotionParams): number {
  switch (move) {
    case 'drift':
      return p.driftMs;
    case 'twinkle':
      return p.twinkleMs;
    case 'pulse':
      return p.pulseMs;
    case 'bat':
      return p.batMs;
    case 'ghost':
      return p.ghostMs;
    case 'float':
      return p.floatMs;
    case 'hop':
    case 'bob':
      return p.hopMs;
    case 'sway':
      return p.swayMs;
    case 'meteor':
      return p.meteorMs;
    case 'flake':
      return p.flakeMs;
    case 'petal':
      return p.petalMs;
  }
}

/** 0 → 1 → 0 once over the cycle, eased like a sine. */
const wave = (u: number): number => (1 - Math.cos(2 * Math.PI * u)) / 2;

/** Share of a meteor's cycle in which it is seen; the rest is the pause between two. */
export const METEOR_FLASH = 0.24;
/** Travel of a meteor, px (down and to the left). */
const METEOR = { dx: -300, dy: 170 };
/** A falling piece starts this far above the scene's top and runs to this far below it, px. */
const FALL = { from: -20, to: 500, sway: 12 };
/** Share of the cycle a hopping piece is in the air. */
const HOP_AIR = 0.55;

/** The pose of a move at `u` (0..1 of its cycle). Pure. */
export function poseOf(move: DecorMove, u: number, p: MotionParams): Pose {
  const w = wave(u);
  switch (move) {
    case 'drift':
      return { ...REST, dx: p.driftPx * Math.sin(2 * Math.PI * u) };
    case 'twinkle':
      return { ...REST, alpha: 0.3 + 0.7 * w, sx: 0.6 + 0.6 * w, sy: 0.6 + 0.6 * w };
    case 'pulse': {
      const scale = 1 + p.pulseShare * w;
      return { ...REST, sx: scale, sy: scale };
    }
    case 'bat': {
      // To and fro along the sky; the wings beat six times on the way.
      const flap = 0.85 + 0.15 * Math.cos(2 * Math.PI * 6 * u);
      return { ...REST, dx: p.batPx * (w - 0.45), dy: -4 * Math.sin(2 * Math.PI * u), sy: flap };
    }
    case 'ghost':
      return { ...REST, dy: -6 + 11 * w, rotation: -3 + 6 * w };
    case 'float':
      return { ...REST, dy: 5 - (5 + p.floatPx) * w, alpha: 0.75 + 0.25 * w };
    case 'hop':
    case 'bob':
      return { ...REST, dy: u < HOP_AIR ? -p.hopPx * Math.sin((Math.PI * u) / HOP_AIR) : 0 };
    case 'sway':
      return { ...REST, rotation: p.swayDeg * Math.sin(2 * Math.PI * u) };
    case 'meteor': {
      if (u >= METEOR_FLASH) return { ...REST, alpha: 0 };
      const run = u / METEOR_FLASH;
      const alpha = u < 0.03 ? u / 0.03 : 1 - run;
      return { ...REST, dx: METEOR.dx * run, dy: METEOR.dy * run, alpha };
    }
    case 'flake':
    case 'petal':
      return {
        ...REST,
        dx: FALL.sway * Math.sin(Math.PI * u),
        dy: FALL.from + (FALL.to - FALL.from) * u,
      };
  }
}

/** One decor piece moving: the image it moves and where it rests. */
export interface MovingDecor {
  readonly image: {
    setPosition(x: number, y: number): unknown;
    setAngle(degrees: number): unknown;
    setScale(x: number, y: number): unknown;
    setAlpha(alpha: number): unknown;
  };
  readonly move: DecorMove;
  /** Where the piece rests and its own scale (mirrored: negative x). */
  readonly x: number;
  readonly y: number;
  readonly scaleX: number;
  readonly scaleY: number;
  /** Period against the feel value. */
  readonly k: number;
  /** Position in the cycle, 0..1; the piece's own start. */
  u: number;
}

/** Moves the pieces of a scene by `deltaMs`: each advances in its cycle and takes its pose. */
export class DecorMotion {
  private readonly pieces: MovingDecor[] = [];

  constructor(private readonly feel: FeelSettings) {}

  add(piece: MovingDecor): void {
    this.pieces.push(piece);
    this.apply(piece, motionParams(this.feel));
  }

  get size(): number {
    return this.pieces.length;
  }

  update(deltaMs: number): void {
    const params = motionParams(this.feel);
    for (const piece of this.pieces) {
      const cycle = periodOf(piece.move, params) * piece.k;
      piece.u = (piece.u + deltaMs / cycle) % 1;
      this.apply(piece, params);
    }
  }

  private apply(piece: MovingDecor, params: MotionParams): void {
    const pose = poseOf(piece.move, piece.u, params);
    const { image } = piece;
    image.setPosition(piece.x + pose.dx, piece.y + pose.dy);
    image.setAngle(pose.rotation);
    image.setScale(piece.scaleX * pose.sx, piece.scaleY * pose.sy);
    image.setAlpha(pose.alpha);
  }

  clear(): void {
    this.pieces.length = 0;
  }
}
