import type { ReloadLedger } from '../ports';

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

export type ReloadClaim = 'granted' | 'limit' | 'unwritable';

/**
 * Asks the ledger for a reload: `granted` once it is written down, `limit` when too many were made
 * lately, `unwritable` when the ledger cannot remember it (a reload nobody counts could repeat for
 * ever). A ledger that cannot be read counts as an empty one.
 */
export async function claimReload(ledger: ReloadLedger, now: number): Promise<ReloadClaim> {
  let earlier: number[] = [];
  try {
    earlier = await ledger.read();
  } catch {
    /* no history: one reload is still fine */
  }
  const { allowed, kept } = mayReload(earlier, now);
  if (!allowed) return 'limit';
  try {
    await ledger.write([...kept, now]);
  } catch {
    return 'unwritable';
  }
  return 'granted';
}
