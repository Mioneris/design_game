/** What the scene knows when it decides whether the auto-clean button is on screen (TZ, «Реклама»). */
export interface AutoCleanState {
  /** The first order of the game: cleaned by hand, no button. */
  readonly tutorial: boolean;
  /** Tasks left in the room being cleaned; none means the room is clean (also after an auto-clean). */
  readonly tasksLeft: number;
  /** How long the room has been cleaned for, ms; the scene's own clock, not the app's. */
  readonly elapsedMs: number;
}

/**
 * The button shows only while there is something to skip, not in the tutorial and not at once: the
 * first `showMs` are for the player's own hands. One ad per room needs no flag of its own: the ad
 * closes every task, and a clean room has none left.
 */
export function autoCleanVisible(state: AutoCleanState, showMs: number): boolean {
  return !state.tutorial && state.tasksLeft > 0 && state.elapsedMs >= showMs;
}
