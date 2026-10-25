import { describe, expect, it } from 'vitest';
import { clampScroll, revealScroll } from '../src/presentation/strip-math';

describe('zone strip scroll', () => {
  it('cannot scroll past the start or the end', () => {
    expect(clampScroll(30, 520, 360)).toBe(0);
    expect(clampScroll(-999, 520, 360)).toBe(-160);
    expect(clampScroll(-80, 520, 360)).toBe(-80);
  });

  it('does not move a strip that fits the view', () => {
    expect(clampScroll(-50, 300, 360)).toBe(0);
  });

  it('brings a tab hidden on the right into view, with a margin', () => {
    // tab at 400..466 on a 520 wide strip: its right edge goes to view - margin (360 - 14)
    expect(revealScroll(0, 400, 66, 520, 360)).toBe(-120);
    expect(revealScroll(0, 300, 66, 520, 360)).toBe(-20);
  });

  it('brings a tab hidden on the left into view', () => {
    expect(revealScroll(-160, 14, 66, 520, 360)).toBe(0);
    expect(revealScroll(-100, 86, 66, 520, 360)).toBe(-72);
  });

  it('leaves a visible tab alone', () => {
    expect(revealScroll(-20, 100, 66, 520, 360)).toBe(-20);
  });
});
