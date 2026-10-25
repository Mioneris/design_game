import { describe, expect, it } from 'vitest';
import { deriveSeed, mulberry32, Rng } from '../src/domain/rng';

describe('mulberry32 / Rng (T5)', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = mulberry32(123);
    const b = mulberry32(123);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('gives different sequences for different seeds', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });

  it('stays inside [0, 1)', () => {
    const next = mulberry32(99);
    for (let i = 0; i < 1000; i++) {
      const value = next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('int is inclusive on both ends and reaches both', () => {
    const rng = new Rng(5);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(rng.int(2, 4));
    expect([...seen].sort()).toEqual([2, 3, 4]);
  });

  it('shuffle returns a permutation and leaves the input alone', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const shuffled = new Rng(8).shuffle(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...shuffled].sort()).toEqual(input);
  });

  it('weightedPick never picks a zero-weight item', () => {
    const rng = new Rng(3);
    for (let i = 0; i < 200; i++) {
      expect(rng.weightedPick(['x', 'y'], (item) => (item === 'x' ? 0 : 1))).toBe('y');
    }
  });

  it('pick and weightedPick reject empty input', () => {
    expect(() => new Rng(1).pick([])).toThrow(RangeError);
    expect(() => new Rng(1).weightedPick([], () => 1)).toThrow(RangeError);
  });

  it('deriveSeed is stable and spreads neighbouring salts', () => {
    expect(deriveSeed(7, 1)).toBe(deriveSeed(7, 1));
    expect(deriveSeed(7, 1)).not.toBe(deriveSeed(7, 2));
    expect(deriveSeed(7, 1)).not.toBe(deriveSeed(8, 1));
    expect(deriveSeed(7, 'a')).toBeGreaterThanOrEqual(0);
  });
});
