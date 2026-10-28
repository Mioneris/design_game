import { mechanicOf } from './dirt-mechanics';
import type { RoomView } from './room-view';

/** What the tutorial asks the player to do now, in the order the first order goes. */
export type TutorialStep = 'drag' | 'erase' | 'pick' | 'done';

/** What the save keeps of the tutorial (Ф8a): only that it was passed. */
export interface TutorialSnapshot {
  readonly done: boolean;
}

/**
 * The step the hint shows, read from the room itself: a step ends the moment its goal is met, so
 * the hint goes away on its own and a reload in the middle lands on the right step. Null: nothing
 * to point at (cleaned up and choosing, or no step left).
 */
export function tutorialStep(view: RoomView): TutorialStep | null {
  if (!view.isCleaned) {
    const open = view.tasks.filter((t) => !t.done);
    // The hint follows the gesture, not the kind of dirt: old furniture is dragged like trash.
    if (open.some((t) => mechanicOf(t.kind) === 'drag')) return 'drag';
    if (open.some((t) => mechanicOf(t.kind) === 'erase')) return 'erase';
    return null;
  }
  if (view.canFinish) return 'done';
  return view.chosen === 0 ? 'pick' : null;
}
