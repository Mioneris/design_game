import { describe, expect, it } from 'vitest';
import { DomainError } from '../src/domain/errors';
import { StripPeel } from '../src/domain/strip-peel';

describe('StripPeel (directed wiping)', () => {
  it('starts on the first strip, and later strips are locked', () => {
    const peel = new StripPeel(4, 0.85);
    expect(peel.current).toBe(0);
    expect(peel.canWipe(0)).toBe(true);
    expect([1, 2, 3].some((i) => peel.canWipe(i))).toBe(false);
  });

  it('ignores the brush on a locked strip', () => {
    const peel = new StripPeel(3, 0.85);
    expect(peel.report(1, 0.9)).toBe(false);
    expect(peel.progressOf(1)).toBe(0);
    expect(peel.progress).toBe(0);
  });

  it('unlocks the next strip once the current one reaches the threshold, and snaps it to done', () => {
    const peel = new StripPeel(3, 0.8);
    expect(peel.report(0, 0.79)).toBe(true);
    expect(peel.isDone(0)).toBe(false);
    expect(peel.canWipe(1)).toBe(false);
    expect(peel.report(0, 0.8)).toBe(true);
    expect(peel.progressOf(0)).toBe(1);
    expect(peel.current).toBe(1);
    expect(peel.canWipe(0)).toBe(false);
    expect(peel.canWipe(1)).toBe(true);
  });

  it('only grows: a lower report changes nothing', () => {
    const peel = new StripPeel(2, 0.9);
    peel.report(0, 0.5);
    expect(peel.report(0, 0.3)).toBe(false);
    expect(peel.progressOf(0)).toBe(0.5);
  });

  it('reports the mean of the strips and is done once all are', () => {
    const peel = new StripPeel(4, 0.5);
    peel.report(0, 0.5);
    expect(peel.progress).toBeCloseTo(0.25);
    peel.report(1, 0.5);
    peel.report(2, 0.5);
    expect(peel.done).toBe(false);
    peel.report(3, 0.5);
    expect(peel.done).toBe(true);
    expect(peel.current).toBeNull();
    expect(peel.progress).toBe(1);
  });

  it('refuses nonsense', () => {
    expect(() => new StripPeel(0, 0.8)).toThrow(DomainError);
    expect(() => new StripPeel(2, 0)).toThrow(DomainError);
    expect(() => new StripPeel(2, 1.5)).toThrow(DomainError);
    const peel = new StripPeel(2, 0.8);
    expect(() => peel.report(2, 0.5)).toThrow(DomainError);
    expect(() => peel.report(-1, 0.5)).toThrow(DomainError);
    expect(() => peel.report(0, 1.2)).toThrow(DomainError);
    expect(() => peel.report(0, Number.NaN)).toThrow(DomainError);
  });

  it('a threshold of 1 needs the strip wiped completely', () => {
    const peel = new StripPeel(1, 1);
    expect(peel.report(0, 0.99)).toBe(true);
    expect(peel.done).toBe(false);
    peel.report(0, 1);
    expect(peel.done).toBe(true);
  });
});
