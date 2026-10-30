import { describe, expect, it } from 'vitest';
import { autoCleanVisible } from '../src/application/auto-clean';

const SHOW = 20000;
const base = { tutorial: false, tasksLeft: 4, elapsedMs: SHOW };

describe('autoCleanVisible', () => {
  it('waits for the first seconds of hand cleaning', () => {
    expect(autoCleanVisible({ ...base, elapsedMs: SHOW - 1 }, SHOW)).toBe(false);
    expect(autoCleanVisible(base, SHOW)).toBe(true);
  });

  it('is off in the tutorial order', () => {
    expect(autoCleanVisible({ ...base, tutorial: true }, SHOW)).toBe(false);
  });

  it('is off once nothing is left to clean', () => {
    expect(autoCleanVisible({ ...base, tasksLeft: 0 }, SHOW)).toBe(false);
  });
});
