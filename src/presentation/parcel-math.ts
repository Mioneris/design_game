import type { Point } from './camera-math';

/** The packaging art is drawn for a 1.2 x 1.2 footprint: the size of its frame, base px. */
export const PACKAGING_FRAME = { width: 68, height: 74 } as const;
/** How far below the anchor the lowest point of a closed box lies (`box-closed`: 30.2 + the outline). */
export const PACKAGING_BOTTOM = 31;
/** A parcel covers this share of the item's box, so that the item hides behind it. */
const COVER_SHARE = 0.85;

export interface FallSpec {
  readonly fallMs: number;
  /** Height the parcel falls from, base px. */
  readonly height: number;
  readonly bounceMs: number;
  readonly bounceHeight: number;
}

/** Where a falling parcel is `ms` after it was let go. */
export interface FallPose {
  /** How far above its rest the parcel is, px (0 at rest). */
  readonly lift: number;
  /** Size of the shadow, 0..1 of the full one: small while it is far, full when it lands. */
  readonly shadow: number;
  /** The impact has happened (the parcel is on the floor, or bouncing off it). */
  readonly landed: boolean;
  readonly done: boolean;
}

const SHADOW_FAR = 0.35;

export const fallDurationMs = (spec: FallSpec): number => spec.fallMs + spec.bounceMs;

/**
 * The fall: gravity (quadratic) down to the floor, then one bounce that goes up and comes down.
 * The shadow grows with the approach (it is what tells the eye where the parcel will land).
 */
export function fallPose(ms: number, spec: FallSpec): FallPose {
  if (ms >= fallDurationMs(spec)) return { lift: 0, shadow: 1, landed: true, done: true };
  if (ms < spec.fallMs) {
    const p = Math.max(0, ms) / spec.fallMs;
    return {
      lift: spec.height * (1 - p * p),
      shadow: SHADOW_FAR + (1 - SHADOW_FAR) * p * p,
      landed: false,
      done: false,
    };
  }
  const q = (ms - spec.fallMs) / spec.bounceMs;
  const lift = spec.bounceHeight * 4 * q * (1 - q);
  return {
    lift,
    shadow: 1 - 0.12 * (lift / Math.max(1, spec.bounceHeight)),
    landed: true,
    done: false,
  };
}

/**
 * Scale of a parcel for an item whose picture fills `box` (base px): the packaging frame covers
 * `COVER_SHARE` of it, held between the limits of content/parcels.json.
 */
export function parcelScale(
  box: { readonly w: number; readonly h: number },
  limits: { readonly min: number; readonly max: number },
): number {
  const fit = Math.max(box.w / PACKAGING_FRAME.width, box.h / PACKAGING_FRAME.height) * COVER_SHARE;
  return Math.min(limits.max, Math.max(limits.min, fit));
}

/**
 * Where a parcel's anchor goes so that its lowest point stands on the lowest point of the item,
 * in the middle of it: that is the footprint's front corner for a thing on the floor.
 */
export function parcelAnchor(
  box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  scale: number,
): Point {
  return { x: box.x + box.w / 2, y: box.y + box.h - PACKAGING_BOTTOM * scale };
}

/** 0..1: how far a pull of `distance` has come towards `need`. */
export function pullProgress(distance: number, need: number): number {
  if (need <= 0) return 1;
  return Math.min(1, Math.max(0, distance / need));
}

/** Length of the way the finger went from `from` to `to`. */
export const travelled = (from: Point, to: Point): number =>
  Math.hypot(to.x - from.x, to.y - from.y);

/**
 * The roll's swipe: `progress` (0..1) plus one more finger step from `from` to `to`, `need` px of
 * path in all. Any direction counts and back and forth too: it is the length of the way that
 * unrolls it, not where it leads (a swipe across the roll has to work as well as one along it).
 */
export function swipeProgress(progress: number, from: Point, to: Point, need: number): number {
  return pullProgress(progress * need + travelled(from, to), need);
}

/** Enough bubbles are popped for the wrap to fall away by itself. */
export function bubblesDone(popped: number, total: number, share: number): boolean {
  return total > 0 && popped >= Math.ceil(total * share);
}
