import { describe, expect, it } from 'vitest';
import { CleaningTask, layoutDirt } from '../src/domain/cleaning';
import { DomainError } from '../src/domain/errors';
import { roomTypeId } from '../src/domain/ids';
import { testContent } from './helpers/content';

const room = testContent().roomTypes.get(roomTypeId('r1'))!;

describe('layoutDirt (T5: layout comes from the seed)', () => {
  it('is identical for the same seed and differs between seeds', () => {
    const snap = (seed: number) => layoutDirt(room, seed, 0.85).map((t) => t.toSnapshot());
    expect(snap(1)).toEqual(snap(1));
    const variants = new Set([1, 2, 3, 4, 5, 6].map((seed) => JSON.stringify(snap(seed))));
    expect(variants.size).toBeGreaterThan(1);
  });

  it('places the configured counts of each kind', () => {
    const tasks = layoutDirt(room, 9, 0.85);
    expect(tasks.filter((t) => t.kind === 'trash')).toHaveLength(2);
    expect(tasks.filter((t) => t.kind === 'stain')).toHaveLength(1);
  });

  it('never puts two tasks on one cell, and only on spots that allow the kind', () => {
    for (let seed = 0; seed < 50; seed++) {
      const tasks = layoutDirt(room, seed, 0.85);
      const cells = tasks.map((t) => `${t.u},${t.v}`);
      expect(new Set(cells).size).toBe(cells.length);
      for (const t of tasks) {
        const spot = room.dirtSpots.find((s) => s.u === t.u && s.v === t.v);
        expect(spot?.kinds).toContain(t.kind);
      }
    }
  });

  it('stains finish at the configured threshold, trash only at 100%', () => {
    const tasks = layoutDirt(room, 4, 0.7);
    expect(tasks.filter((t) => t.kind === 'stain').every((t) => t.completeAt === 0.7)).toBe(true);
    expect(tasks.filter((t) => t.kind === 'trash').every((t) => t.completeAt === 1)).toBe(true);
  });

  it('gives a room without dirt counts no tasks', () => {
    const clean = testContent().roomTypes.get(roomTypeId('r2'))!;
    expect(layoutDirt(clean, 1, 0.85)).toEqual([]);
  });
});

describe('CleaningTask', () => {
  const stain = () => CleaningTask.create('stain_1', 'stain', 0, 0, 0.85);

  it('progress only grows', () => {
    const task = stain();
    expect(task.report(0.5)).toEqual({ progressed: true, completed: false });
    expect(task.report(0.3)).toEqual({ progressed: false, completed: false });
    expect(task.progress).toBe(0.5);
  });

  it('completes at the threshold and snaps to 100%', () => {
    const task = stain();
    expect(task.report(0.84).completed).toBe(false);
    expect(task.report(0.85)).toEqual({ progressed: true, completed: true });
    expect(task.done).toBe(true);
    expect(task.progress).toBe(1);
  });

  it('ignores reports after completion', () => {
    const task = stain();
    task.report(1);
    expect(task.report(1)).toEqual({ progressed: false, completed: false });
  });

  it.each([-0.1, 1.1, Number.NaN])('rejects progress %s', (value) => {
    expect(() => stain().report(value)).toThrow(DomainError);
  });

  it('survives a snapshot round trip', () => {
    const task = stain();
    task.report(0.4);
    expect(CleaningTask.restore(task.toSnapshot()).toSnapshot()).toEqual(task.toSnapshot());
  });
});
