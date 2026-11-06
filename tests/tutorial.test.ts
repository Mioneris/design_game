import { describe, expect, it } from 'vitest';
import type { RoomView, TaskView } from '../src/application/room-view';
import { gestureStep, tutorialStep, type HintStep } from '../src/application/tutorial';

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

describe('tutorialStep (the funnel of the first order, analytics)', () => {
  it('goes through the cleaning in the room order: drag, wipe, pull, break', () => {
    const all = [
      task('t1', 'trash'),
      task('s1', 'stain'),
      task('w1', 'wallpaper'),
      task('fl', 'floor'),
    ];
    expect(tutorialStep(view({ tasks: all }))).toBe('drag');
    expect(tutorialStep(view({ tasks: [task('s1', 'stain'), task('fl', 'floor')] }))).toBe('erase');
    expect(tutorialStep(view({ tasks: [task('w1', 'wallpaper'), task('fl', 'floor')] }))).toBe(
      'pull',
    );
    expect(tutorialStep(view({ tasks: [task('fl', 'floor')] }))).toBe('break');
  });

  it('a tiled room breaks its walls (Р7: the first order is the bathroom)', () => {
    expect(tutorialStep(view({ tiled: true, tasks: [task('w1', 'wallpaper')] }))).toBe('break');
  });

  it('follows the gesture: old furniture is dragged like trash', () => {
    expect(tutorialStep(view({ tasks: [task('f1', 'furniture')] }))).toBe('drag');
  });

  it('then the first pick, then "Done"; nothing in between', () => {
    expect(tutorialStep(view({ isCleaned: true, chosen: 0 }))).toBe('pick');
    expect(tutorialStep(view({ isCleaned: true, chosen: 2 }))).toBeNull();
    expect(tutorialStep(view({ isCleaned: true, chosen: 4, canFinish: true }))).toBe('done');
  });
});

describe('gestureStep (the finger shows each new action once, Р7)', () => {
  const none = new Set<HintStep>();

  it('shows drag, wipe, break and pick in the order of the first order, each until it is done', () => {
    const room = (tasks: TaskView[]) => view({ tiled: true, tasks });
    const first = [
      task('t1', 'trash'),
      task('t2', 'trash'),
      task('s1', 'stain'),
      task('w1', 'wallpaper'),
      task('fl', 'floor'),
    ];
    expect(gestureStep(room(first), none)).toBe('drag');
    expect(gestureStep(room(first), new Set<HintStep>(['drag']))).toBe('erase');
    // Breaking waits for the trash and the stain to go.
    expect(gestureStep(room(first), new Set<HintStep>(['drag', 'erase']))).toBeNull();
    const cleared = [task('t1', 'trash', true), task('s1', 'stain', true), task('fl', 'floor')];
    expect(gestureStep(room(cleared), new Set<HintStep>(['drag', 'erase']))).toBe('break');
    expect(gestureStep(view({ isCleaned: true, chosen: 0 }), new Set<HintStep>(['break']))).toBe(
      'pick',
    );
  });

  it('a learned action is never shown again', () => {
    const learned = new Set<HintStep>(['drag', 'erase', 'pull', 'break', 'pick']);
    const all = [
      task('t1', 'trash'),
      task('s1', 'stain'),
      task('w1', 'wallpaper'),
      task('fl', 'floor'),
    ];
    expect(gestureStep(view({ tasks: all }), learned)).toBeNull();
    expect(gestureStep(view({ isCleaned: true, chosen: 0 }), learned)).toBeNull();
  });

  it('shows the first pull of a wallpapered room once the earlier actions are known', () => {
    const tasks = [task('t1', 'trash'), task('w1', 'wallpaper')];
    expect(gestureStep(view({ tasks }), new Set<HintStep>(['drag']))).toBe('pull');
  });

  it('skips tasks that are done, and the pick once something is chosen', () => {
    expect(gestureStep(view({ tasks: [task('t1', 'trash', true)] }), none)).toBeNull();
    expect(gestureStep(view({ isCleaned: true, chosen: 1 }), none)).toBeNull();
  });
});
