/** The rules of the freeze guard (`freeze-guard.ts`), without Phaser so they can be tested. */

/** This many failed frames in a row: the game is broken, not a single bad object. */
export const BROKEN_FRAMES = 30;
/** No more than this many reloads in `RELOAD_WINDOW_MS`, or a reload loop would hide the bug. */
export const MAX_RELOADS = 2;
export const RELOAD_WINDOW_MS = 60_000;

/** Whether another reload is allowed, given the times of the earlier ones (pure, tested). */
export function mayReload(
  earlier: readonly number[],
  now: number,
): { allowed: boolean; kept: number[] } {
  const kept = earlier.filter((t) => now - t < RELOAD_WINDOW_MS);
  return { allowed: kept.length < MAX_RELOADS, kept };
}
