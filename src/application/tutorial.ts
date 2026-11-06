import { canBreak, mechanicOf, type Mechanic } from './dirt-mechanics';
import type { RoomView } from './room-view';

/**
 * What the finger shows (Р7): each new action once, in the order a room asks for them: dragging,
 * wiping, pulling a wall, breaking tile or boards, picking a look. There is no tutorial order of its
 * own any more: the first order is a plain one and the finger only points at what is new.
 */
export type HintStep = Mechanic | 'pick';

/**
 * The steps of the first order the funnel shows (analytics, Р6c/Р7): the hint steps and `done`
 * (every zone is furnished, «Готово» can be pressed), which has no finger.
 */
export type TutorialStep = HintStep | 'done';

/** What the save keeps of the first order (Ф8a): only that it was finished. */
export interface TutorialSnapshot {
  readonly done: boolean;
}

/**
 * Actions a player who has finished the first order knows without being shown (the first order
 * drags, wipes and picks). Pulling and breaking are taught when they first come up in a run.
 */
export const LEARNED_IN_FIRST_ORDER: readonly HintStep[] = ['drag', 'erase', 'pick'];

/**
 * The action the finger points at: the first one in the room's order that the player has not done
 * yet (`learned`). The cleaning comes first (trash and old furniture are dragged, stains wiped, then
 * walls and floors; breaking waits for the trash, stains and old furniture to go), then the first
 * pick in a clean room. Null: nothing new to show.
 */
export function gestureStep(view: RoomView, learned: ReadonlySet<HintStep>): HintStep | null {
  if (view.isCleaned) {
    return view.chosen === 0 && !learned.has('pick') ? 'pick' : null;
  }
  const open = view.tasks.filter((t) => !t.done);
  for (const mechanic of ['drag', 'erase', 'pull', 'break'] as const) {
    if (learned.has(mechanic)) continue;
    if (!open.some((t) => mechanicOf(t.kind, view.tiled) === mechanic)) continue;
    // Breaking waits for the trash, stains and old furniture to go.
    if (mechanic === 'break' && !canBreak(view.tasks)) continue;
    return mechanic;
  }
  return null;
}

/**
 * The step of the funnel the room is at (analytics only): what is left to do, in the room's order.
 * A step ends the moment its goal is met, so a reload in the middle lands on the right step.
 */
export function tutorialStep(view: RoomView): TutorialStep | null {
  if (!view.isCleaned) {
    const open = view.tasks.filter((t) => !t.done);
    for (const mechanic of ['drag', 'erase', 'pull', 'break'] as const) {
      if (open.some((t) => mechanicOf(t.kind, view.tiled) === mechanic)) return mechanic;
    }
    return null;
  }
  if (view.canFinish) return 'done';
  return view.chosen === 0 ? 'pick' : null;
}
