import { describe, expect, it } from 'vitest';
import type { RoomView, TaskView } from '../src/application/room-view';
import { tutorialStep } from '../src/application/tutorial';

const task = (id: string, kind: TaskView['kind'], done = false): TaskView => ({
  id,
  kind,
  u: 1,
  v: 1,
  done,
  progress: done ? 1 : 0,
  completeAt: 1,
});

/** Only the fields the step reads; the rest of the view is the scene's business. */
function view(patch: Partial<RoomView>): RoomView {
  return {
    isCleaned: false,
    tasks: [],
    chosen: 0,
    total: 7,
    canFinish: false,
    ...patch,
  } as RoomView;
}

describe('tutorialStep', () => {
  it('points at the trash first, while any piece is left', () => {
    const tasks = [task('s1', 'stain'), task('t1', 'trash'), task('t2', 'trash', true)];
    expect(tutorialStep(view({ tasks }))).toBe('drag');
  });

  it('moves on to the stains once the trash is out', () => {
    const tasks = [task('s1', 'stain'), task('t1', 'trash', true)];
    expect(tutorialStep(view({ tasks }))).toBe('erase');
  });

  it('follows the gesture: old furniture is dragged, wallpaper and the floor are wiped', () => {
    expect(tutorialStep(view({ tasks: [task('f1', 'furniture'), task('s1', 'stain')] }))).toBe(
      'drag',
    );
    expect(tutorialStep(view({ tasks: [task('w1', 'wallpaper')] }))).toBe('erase');
    expect(
      tutorialStep(view({ tasks: [task('fl', 'floor'), task('f1', 'furniture', true)] })),
    ).toBe('erase');
  });

  it('skips a step the room has nothing for', () => {
    expect(tutorialStep(view({ tasks: [task('s1', 'stain')] }))).toBe('erase');
    expect(tutorialStep(view({ tasks: [task('t1', 'trash')] }))).toBe('drag');
  });

  it('asks for the first pick in a clean room, then goes quiet until "Done" is lit', () => {
    const tasks = [task('t1', 'trash', true)];
    expect(tutorialStep(view({ isCleaned: true, tasks }))).toBe('pick');
    expect(tutorialStep(view({ isCleaned: true, tasks, chosen: 1 }))).toBeNull();
    expect(tutorialStep(view({ isCleaned: true, tasks, chosen: 6 }))).toBeNull();
    expect(tutorialStep(view({ isCleaned: true, tasks, chosen: 7, canFinish: true }))).toBe('done');
  });

  it('has nothing to say about a room that needs no cleaning and has no tasks left', () => {
    expect(tutorialStep(view({ tasks: [task('t1', 'trash', true)] }))).toBeNull();
  });
});
