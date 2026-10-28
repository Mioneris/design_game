import { canBreak, mechanicOf, type Mechanic } from './dirt-mechanics';
import type { RoomView } from './room-view';

/** What the tutorial asks the player to do now, in the order the first order goes. */
export type TutorialStep = 'drag' | 'erase' | 'pull' | 'break' | 'pick' | 'done';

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

/**
 * The hint of a gesture the player has not learned yet (Ф10.6.4): the first strip of wallpaper to
 * pull, the first piece of tile or floor to break. Outside the tutorial order; once the player has done it
 * (`learned`) it never shows again in this session. Null: nothing to point at.
 */
export function gestureStep(view: RoomView, learned: ReadonlySet<Mechanic>): TutorialStep | null {
  if (view.isCleaned) return null;
  for (const task of view.tasks) {
    if (task.done) continue;
    const mechanic = mechanicOf(task.kind, view.tiled);
    if (mechanic === 'pull' && !learned.has(mechanic)) return mechanic;
    // Breaking waits for the trash, stains and old furniture to go.
    if (mechanic === 'break' && !learned.has(mechanic) && canBreak(view.tasks)) return mechanic;
  }
  return null;
}
