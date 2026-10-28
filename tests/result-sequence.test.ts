import { describe, expect, it } from 'vitest';
import { planResultWipes } from '../src/presentation/result-sequence';

const all = (): boolean => true;

describe('planResultWipes', () => {
  it('a one-room order wipes the room alone, without a dip', () => {
    expect(planResultWipes([], 'h/living', all)).toEqual([
      { slot: 'h/living', live: true, dip: false },
    ]);
  });

  it('a two-room order wipes the closed room first, then the finished one', () => {
    const wipes = planResultWipes(['h/living'], 'h/kitchen', all);
    expect(wipes.map((w) => w.slot)).toEqual(['h/living', 'h/kitchen']);
    expect(wipes.map((w) => w.live)).toEqual([false, true]);
  });

  it('dips before every wipe of a two-room order: no cut from one room to another', () => {
    const wipes = planResultWipes(['h/living'], 'h/kitchen', all);
    expect(wipes.every((w) => w.dip)).toBe(true);
  });

  it('skips a closed room whose pictures are gone and then has no dip', () => {
    expect(planResultWipes(['h/living'], 'h/kitchen', (slot) => slot !== 'h/living')).toEqual([
      { slot: 'h/kitchen', live: true, dip: false },
    ]);
  });

  it('never wipes the same room twice', () => {
    const slots = planResultWipes(['a', 'b'], 'c', all).map((w) => w.slot);
    expect(new Set(slots).size).toBe(slots.length);
  });
});
