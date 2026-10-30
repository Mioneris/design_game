import type { Point } from './camera-math';

/** A parcel covers this share of the item's box (the packagings are compact: the item is bigger). */
const COVER_SHARE = 0.55;

/** The size of a closed packaging's picture, base px, and how far its lowest point lies below the anchor. */
export interface PackagingFrame {
  readonly width: number;
  readonly height: number;
  readonly bottom: number;
  /** How far the middle of the picture lies to the right of the anchor (the anchor is a corner of the footprint, not its middle). */
  readonly centreX: number;
}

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
  frame: PackagingFrame,
): number {
  const fit = Math.max(box.w / frame.width, box.h / frame.height) * COVER_SHARE;
  return Math.min(limits.max, Math.max(limits.min, fit));
}

/**
 * Where a parcel's anchor goes so that the middle of its picture stands in the middle of the item
 * and its lowest point on the lowest point of the item: the footprint's front corner for a thing
 * on the floor.
 */
export function parcelAnchor(
  box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  scale: number,
  frame: PackagingFrame,
): Point {
  return { x: box.x + box.w / 2 - frame.centreX * scale, y: box.y + box.h - frame.bottom * scale };
}

/** 0..1: how far a pull of `distance` has come towards `need`. */
export function pullProgress(distance: number, need: number): number {
  if (need <= 0) return 1;
  return Math.min(1, Math.max(0, distance / need));
}

/** Length of the way the finger went from `from` to `to`. */
export const travelled = (from: Point, to: Point): number =>
  Math.hypot(to.x - from.x, to.y - from.y);

/** Enough bubbles are popped for the wrap to settle by itself. */
export function bubblesDone(popped: number, total: number, share: number): boolean {
  return total > 0 && popped >= Math.ceil(total * share);
}
