import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PORTRAIT_WINDOW } from '../src/presentation/portrait-plan';

/** Bounding box of one sub-path of an absolute-coordinate path (M, L, C, Z only: the ring's). */
function bounds(d: string): { left: number; top: number; right: number; bottom: number } {
  const numbers = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const xs = numbers.filter((_, i) => i % 2 === 0);
  const ys = numbers.filter((_, i) => i % 2 === 1);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

describe('portrait window', () => {
  it('is the inner cut-out of the ring, which clips the parts', () => {
    const svg = readFileSync('art/src/ui/portrait-ring.svg', 'utf8');
    const path = /<path d="([^"]+)"/.exec(svg)?.[1] ?? '';
    const [outer, inner] = path.split('Z').filter((part) => part.trim() !== '');
    expect(inner).toBeDefined();
    const hole = bounds(inner!);
    const { left, top, right, bottom } = PORTRAIT_WINDOW;
    expect(hole).toEqual({ left, top, right, bottom });
    // The corners are round from where the straight edge ends: the path starts there.
    expect(inner!.trim().startsWith(`M${left + PORTRAIT_WINDOW.radius} ${top}`)).toBe(true);
    expect(bounds(outer!).left).toBeLessThan(left);
  });
});
