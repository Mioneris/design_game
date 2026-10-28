/**
 * The motion of a torn strip (Ф10.6.4), apart from Phaser so that it can be tested: the sheet
 * follows the finger on a spring, falls back when let go early, and flies off down the room when it
 * is torn far enough.
 */
export interface Spring {
  /** Where the sheet is (how far the corner has been pulled, base px) and how fast it moves. */
  position: number;
  velocity: number;
}

/**
 * One step of a damped spring towards `target`. `hz` is how fast it follows (the higher, the
 * tighter), `ratio` the damping: 1 stops without overshoot, less than 1 swings past a little.
 * Stepped in small slices so that a long frame cannot make it blow up.
 */
export function stepSpring(
  spring: Spring,
  target: number,
  hz: number,
  ratio: number,
  dt: number,
): void {
  const omega = 2 * Math.PI * hz;
  const slices = Math.max(1, Math.ceil(dt / 0.008));
  const h = dt / slices;
  for (let i = 0; i < slices; i++) {
    const force = omega * omega * (target - spring.position) - 2 * ratio * omega * spring.velocity;
    spring.velocity += force * h;
    spring.position += spring.velocity * h;
  }
}

export interface FallSpec {
  /** Unit direction the sheet is thrown along, and its speed at the start, px/s. */
  readonly dir: { readonly x: number; readonly y: number };
  readonly speed: number;
  /** Gravity, px/s², pulling down the screen. */
  readonly gravity: number;
  /** Turn of the sheet, rad/s (the sign picks the side). */
  readonly spin: number;
  /** The whole flight, ms. */
  readonly ms: number;
}

export interface Fallen {
  readonly dx: number;
  readonly dy: number;
  readonly angle: number;
  readonly alpha: number;
  readonly done: boolean;
}

/** The share of the flight the sheet stays solid before it fades out on the way down. */
export const FALL_SOLID = 0.3;

/** Where the torn sheet is `elapsed` ms into its flight: it flies off and fades while it falls. */
export function fallAt(spec: FallSpec, elapsed: number): Fallen {
  const t = Math.max(0, elapsed) / 1000;
  const progress = Math.min(1, Math.max(0, elapsed / spec.ms));
  const fade = progress <= FALL_SOLID ? 1 : 1 - (progress - FALL_SOLID) / (1 - FALL_SOLID);
  return {
    dx: spec.dir.x * spec.speed * t,
    dy: spec.dir.y * spec.speed * t + 0.5 * spec.gravity * t * t,
    angle: spec.spin * t,
    alpha: Math.max(0, fade),
    done: progress >= 1,
  };
}

/** Radius of the roll for a given amount of tearing: tight at the start, wider as the sheet comes off. */
export const rollRadius = (base: number, line: number): number => base + 0.06 * line;
