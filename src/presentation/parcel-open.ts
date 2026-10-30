import type { ParcelKind } from '../application/parcel-kind';
import type { SoundKey } from '../application/sound-bank';
import type { Point } from './camera-math';

/**
 * The opening of a packaging, frame by frame (art/STYLE.md §19.3, prototypes/packaging-v2.html):
 * a pure function of the kind and of how far the opening has come, so that the frames can be
 * tested without Phaser. Times in the plans are the prototype's (ms); the scene stretches the
 * whole to `parcelOpenMs`. Shifts are base px of the picture, before the parcel's own scale.
 */

/** A pose of a piece that comes off (tape, band, lid, straps): where it is at a nominal time. */
interface Key {
  readonly t: number;
  readonly x: number;
  readonly y: number;
  /** Degrees. */
  readonly rot: number;
  readonly alpha: number;
}

interface Phase {
  /** Length, nominal ms. */
  readonly ms: number;
  /** The picture of the packaging while the phase lasts. */
  readonly body: string;
  readonly sx?: number;
  readonly sy?: number;
  readonly x?: number;
  /** The scale and shift come in over the phase instead of being there from its start. */
  readonly settle?: boolean;
  /** The packaging's own picture is not drawn (a bubble wrap in scraps). */
  readonly hidden?: boolean;
}

interface PartPlan {
  /** `band` stands for the long box's band, which depends on the zone. */
  readonly id: string;
  readonly keys: readonly Key[];
}

interface Plan {
  readonly phases: readonly Phase[];
  readonly parts: readonly PartPlan[];
  /** The phase in which the thing stands in the packaging: the picture shows it from its start. */
  readonly reveal: number;
  /** The empty packaging fades once the thing shows (off where the pieces fade by themselves). */
  readonly fades?: boolean;
}

const key = (t: number, x: number, y: number, rot = 0, alpha = 1): Key => ({ t, x, y, rot, alpha });

/**
 * A scrap of the torn wrap (§19.4): flies `dx, dy` and turns `rot` degrees from the anchor,
 * decelerating (ease-out) over 400 ms, and fades from 40 % of the way.
 */
const scrap = (id: string, dx: number, dy: number, rot: number): PartPlan => ({
  id,
  keys: [0, 80, 160, 240, 320, 400].map((t) => {
    const p = 1 - (1 - t / 400) ** 2;
    return key(t, dx * p, dy * p, rot * p, t <= 160 ? 1 : 1 - (t - 160) / 240);
  }),
});

const PLANS: Readonly<Record<ParcelKind, Plan>> = {
  box: {
    phases: [
      { ms: 70, body: 'box-closed', sy: 0.95, sx: 1.02, settle: true },
      { ms: 90, body: 'box-half' },
      { ms: 110, body: 'box-open' },
      { ms: 130, body: 'box-open' },
    ],
    parts: [
      {
        id: 'box-tape',
        keys: [key(0, 0, 0), key(70, 0, -6), key(160, 20, -26, 14), key(270, 26, -34, 18, 0)],
      },
    ],
    reveal: 3,
  },
  long: {
    phases: [
      { ms: 70, body: 'long-closed', x: -2, settle: true },
      { ms: 100, body: 'long-open' },
      { ms: 110, body: 'long-open' },
      { ms: 120, body: 'long-open' },
    ],
    parts: [
      // The lid is part of the closed picture: it is drawn as a piece only once it has lifted.
      {
        id: 'long-lid',
        keys: [
          key(0, 0, 0, 0, 0),
          key(69, 0, 0, 0, 0),
          key(70, -10, -12),
          key(170, -10, -12),
          key(280, -40, 6),
          key(400, -52, 14, 0, 0),
        ],
      },
      {
        id: 'band',
        keys: [key(0, 0, 0), key(70, -2, 0), key(170, -12, -22, -8), key(280, -16, -30, -12, 0)],
      },
    ],
    reveal: 3,
  },
  crate: {
    phases: [
      { ms: 80, body: 'crate-closed', sy: 0.96, settle: true },
      { ms: 110, body: 'crate-loose' },
      { ms: 120, body: 'crate-open' },
      { ms: 120, body: 'crate-open' },
    ],
    parts: [
      {
        id: 'crate-lid',
        keys: [
          key(0, 0, 0, 0, 0),
          key(189, 0, 0, 0, 0),
          key(190, 44, -26, 6),
          key(310, 44, -26, 6),
          key(430, 56, -20, 10, 0),
        ],
      },
      {
        id: 'crate-straps',
        keys: [key(0, 0, 0), key(80, 6, -14), key(190, 26, -40, 20), key(300, 32, -48, 24, 0)],
      },
    ],
    reveal: 3,
  },
  // The thing shows at 160 ms (40 %), when the scraps begin to fade.
  bubble: {
    phases: [
      { ms: 160, body: 'bubble-closed', hidden: true },
      { ms: 240, body: 'bubble-closed', hidden: true },
    ],
    parts: [
      scrap('bubble-scrap-a', -44, -52, -28),
      scrap('bubble-scrap-b', 50, -36, 22),
      scrap('bubble-scrap-c', -22, 34, -14),
    ],
    reveal: 1,
    fades: false,
  },
};

const nominal = (plan: Plan): number => plan.phases.reduce((sum, phase) => sum + phase.ms, 0);

export interface PartPose {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  /** Degrees. */
  readonly rot: number;
  readonly alpha: number;
}

export interface OpenPose {
  /** The picture the packaging shows. */
  readonly body: string;
  /** The packaging's own picture (and the popped bubbles on it) is drawn. */
  readonly bodyVisible: boolean;
  readonly x: number;
  readonly sx: number;
  readonly sy: number;
  readonly parts: readonly PartPose[];
  /** The thing stands in the packaging from now on (the picture is the "open" one). */
  readonly revealed: boolean;
  /** 0..1: how far the empty packaging has faded; it starts to when the thing shows. */
  readonly fade: number;
}

const lerp = (from: number, to: number, p: number): number => from + (to - from) * p;
const clamp01 = (p: number): number => Math.min(1, Math.max(0, p));

function partAt(keys: readonly Key[], t: number): Omit<PartPose, 'id'> {
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (!first || !last) return { x: 0, y: 0, rot: 0, alpha: 1 };
  const still = ({ x, y, rot, alpha }: Key): Omit<PartPose, 'id'> => ({ x, y, rot, alpha });
  if (t <= first.t) return still(first);
  if (t >= last.t) return still(last);
  for (let i = 1; i < keys.length; i++) {
    const to = keys[i];
    const from = keys[i - 1];
    if (!to || !from || t > to.t) continue;
    const p = to.t === from.t ? 1 : (t - from.t) / (to.t - from.t);
    return {
      x: lerp(from.x, to.x, p),
      y: lerp(from.y, to.y, p),
      rot: lerp(from.rot, to.rot, p),
      alpha: lerp(from.alpha, to.alpha, p),
    };
  }
  return still(last);
}

/**
 * The packaging `progress` (0..1) of the way through its opening. `band` is the picture of the
 * long box's band.
 */
export function openPose(kind: ParcelKind, progress: number, band: string | null = null): OpenPose {
  const plan = PLANS[kind];
  const t = clamp01(progress) * nominal(plan);
  let index = 0;
  let begins = 0;
  while (index < plan.phases.length - 1 && t >= begins + (plan.phases[index]?.ms ?? 0)) {
    begins += plan.phases[index]?.ms ?? 0;
    index++;
  }
  const phase = plan.phases[index] ?? plan.phases[0];
  if (!phase) throw new Error(`no plan for "${kind}"`);
  const u = clamp01((t - begins) / phase.ms);
  const ease = phase.settle ? u : 1;
  const revealed = index >= plan.reveal;
  return {
    body: phase.body,
    bodyVisible: !phase.hidden,
    x: lerp(0, phase.x ?? 0, ease),
    sx: lerp(1, phase.sx ?? 1, ease),
    sy: lerp(1, phase.sy ?? 1, ease),
    parts: plan.parts.map((part) => {
      const id = part.id === 'band' ? (band ?? '') : part.id;
      return { id, ...partAt(part.keys, t) };
    }),
    revealed,
    fade: revealed && plan.fades !== false ? u : 0,
  };
}

/** Progress (0..1) at which the thing shows. */
export function revealProgress(kind: ParcelKind): number {
  const plan = PLANS[kind];
  const before = plan.phases.slice(0, plan.reveal).reduce((sum, phase) => sum + phase.ms, 0);
  return before / nominal(plan);
}

/** The pieces that come off and so need a picture of their own (ids, with the band as given). */
export function partIds(kind: ParcelKind, band: string | null): readonly string[] {
  return PLANS[kind].parts.map((part) => (part.id === 'band' ? (band ?? '') : part.id));
}

/** What is heard while a packaging opens: at `at` (0..1 of the opening) the sound plays. */
export interface Cue {
  readonly at: number;
  readonly sound: SoundKey;
}

export const OPEN_CUES: Readonly<Record<ParcelKind, readonly Cue[]>> = {
  // The tape tears at the tap, the flaps (or the lid) go a moment later, at the "open" frame.
  box: [
    { at: 0, sound: 'tapeRip' },
    { at: 160 / 400, sound: 'boxOpen' },
  ],
  long: [
    { at: 0, sound: 'tapeRip' },
    { at: 170 / 400, sound: 'boxOpen' },
  ],
  crate: [{ at: 0, sound: 'crateOpen' }],
  bubble: [],
};

/** The sound of a packaging opened in a hurry (skipped): the last of its cues. */
export const hurriedCue = (kind: ParcelKind): SoundKey | null =>
  OPEN_CUES[kind].at(-1)?.sound ?? null;

/**
 * The bubble a tap goes to: the nearest one not popped yet (a bubble is a finger-width, the tap
 * is anywhere on the packaging). Null when all are popped.
 */
export function nearestBubble(
  spots: readonly (readonly [number, number])[],
  popped: ReadonlySet<number>,
  at: Point,
): number | null {
  let best: number | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  spots.forEach(([x, y], i) => {
    if (popped.has(i)) return;
    const distance = Math.hypot(x - at.x, y - at.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  });
  return best;
}
