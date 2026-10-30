/** One wipe of the result screen: the curtain of one room of the order. */
export interface ResultWipe<S extends string = string> {
  readonly slot: S;
  /** The last room of the order, still alive in the scene; the earlier ones are only pictures. */
  readonly live: boolean;
  /**
   * The picture changes to another room's "before" here: it is hidden by a short veil instead of
   * a cut (a cut was the jerk at the start of the result and between the two wipes).
   */
  readonly dip: boolean;
}

/**
 * The wipes of the result, in order (TZ, «Заказ на две комнаты»): the rooms closed earlier first,
 * the room just finished last. A closed room whose pictures are gone (a reload in the second room)
 * has no wipe. A single wipe has no dip: the finished room goes back to its "before" as it always
 * did; with several, every wipe starts from the picture of another room, so each one is dipped.
 */
export function planResultWipes<S extends string>(
  closed: readonly S[],
  last: S,
  hasPictures: (slot: S) => boolean,
): ResultWipe<S>[] {
  const slots = [...closed.filter(hasPictures), last];
  return slots.map((slot, index) => ({
    slot,
    live: index === slots.length - 1,
    dip: slots.length > 1,
  }));
}

/** The feel values the timeline of the result screen is made of (ms, `t = 0` is the end of the last wipe). */
export interface ResultTiming {
  readonly starsAtMs: number;
  readonly litStarMs: number;
  readonly emptyStarMs: number;
  readonly coinStepMs: number;
  readonly coinMs: number;
  readonly maxCoins: number;
}

/** When things happen on the result screen (STYLE §18.4), all from `t = 0`. */
export interface ResultTimeline {
  /** The three stars, left to right: start and length of each one's beat. */
  readonly stars: readonly {
    readonly startMs: number;
    readonly ms: number;
    readonly lit: boolean;
  }[];
  /** `T`: the end of the third star. The payout and the buttons come here, and the buttons are live. */
  readonly settleMs: number;
  /** Start of each flying coin; it lands `coinMs` later. */
  readonly coinStartMs: readonly number[];
  /** The last coin has landed: the whole celebration is over. */
  readonly endMs: number;
}

/**
 * The moments of the result screen. A star begins when the one before it has ended, a lit star
 * beats longer than an unlit one; the payout, the buttons and the coins wait for the third.
 */
export function planResultTimeline(
  stars: 0 | 1 | 2 | 3,
  payout: number,
  timing: ResultTiming,
): ResultTimeline {
  let at = timing.starsAtMs;
  const beats = [0, 1, 2].map((i) => {
    const lit = i < stars;
    const ms = lit ? timing.litStarMs : timing.emptyStarMs;
    const beat = { startMs: at, ms, lit };
    at += ms;
    return beat;
  });
  const count = Math.max(1, Math.min(timing.maxCoins, Math.floor(payout)));
  const coinStartMs = Array.from({ length: count }, (_, i) => at + i * timing.coinStepMs);
  return {
    stars: beats,
    settleMs: at,
    coinStartMs,
    endMs: (coinStartMs[count - 1] ?? at) + timing.coinMs,
  };
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** Progress 0..1 of a span that begins at `at` and lasts `ms`, at time `t`. */
export function span(t: number, at: number, ms: number): number {
  return ms <= 0 ? (t >= at ? 1 : 0) : clamp01((t - at) / ms);
}

export const easeOutCubic = (x: number): number => 1 - (1 - x) ** 3;
export const easeInCubic = (x: number): number => x * x * x;

/** Back ease-out: overshoots 1 by an amount that grows with `s` (1.5 for the ribbon, 1.9 for a star). */
export function easeOutBack(x: number, s: number): number {
  return 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2;
}
