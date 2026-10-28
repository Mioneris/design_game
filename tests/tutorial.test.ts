import { describe, expect, it } from 'vitest';
import type { RoomView, TaskView } from '../src/application/room-view';
import type { Mechanic } from '../src/application/dirt-mechanics';
import { gestureStep, tutorialStep } from '../src/application/tutorial';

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
    tiled: false,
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

  it('follows the gesture: old furniture is dragged like trash', () => {
    expect(tutorialStep(view({ tasks: [task('f1', 'furniture'), task('s1', 'stain')] }))).toBe(
      'drag',
    );
  });

  it('has no step for wallpaper and the floor: the tutorial order has none of them', () => {
    expect(tutorialStep(view({ tasks: [task('w1', 'wallpaper')] }))).toBeNull();
    expect(
      tutorialStep(view({ tasks: [task('fl', 'floor'), task('f1', 'furniture', true)] })),
    ).toBeNull();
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

describe('gestureStep (the first time of a new gesture)', () => {
  const none = new Set<Mechanic>();

  it('shows the pull for wallpaper, the break for the floor and for tile', () => {
    expect(gestureStep(view({ tasks: [task('w1', 'wallpaper')] }), none)).toBe('pull');
    expect(gestureStep(view({ tasks: [task('fl', 'floor')] }), none)).toBe('break');
    expect(gestureStep(view({ tiled: true, tasks: [task('w1', 'wallpaper')] }), none)).toBe(
      'break',
    );
  });

  it('does not show the break while trash, stains or old furniture are left to clear', () => {
    expect(
      gestureStep(view({ tasks: [task('t1', 'trash'), task('fl', 'floor')] }), none),
    ).toBeNull();
    expect(
      gestureStep(view({ tasks: [task('t1', 'trash', true), task('fl', 'floor')] }), none),
    ).toBe('break');
  });

  it('is quiet once the gesture has been learned, or for the old gestures', () => {
    expect(
      gestureStep(view({ tasks: [task('w1', 'wallpaper')] }), new Set<Mechanic>(['pull'])),
    ).toBeNull();
    expect(
      gestureStep(view({ tasks: [task('t1', 'trash'), task('s1', 'stain')] }), none),
    ).toBeNull();
  });

  it('skips tasks that are done and a clean room', () => {
    expect(gestureStep(view({ tasks: [task('w1', 'wallpaper', true)] }), none)).toBeNull();
    expect(
      gestureStep(view({ isCleaned: true, tasks: [task('w1', 'wallpaper')] }), none),
    ).toBeNull();
  });
});
