import { describe, expect, it } from 'vitest';
import { planResultTimeline, planResultWipes } from '../src/presentation/result-sequence';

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

describe('planResultTimeline', () => {
  const timing = {
    starsAtMs: 250,
    litStarMs: 350,
    emptyStarMs: 220,
    coinStepMs: 55,
    coinMs: 650,
    maxCoins: 12,
  };

  it('puts the stars one after another and the buttons at the end of the third', () => {
    const line = planResultTimeline(3, 120, timing);
    expect(line.stars.map((s) => s.startMs)).toEqual([250, 600, 950]);
    expect(line.settleMs).toBe(1300);
  });

  it('settles at 1300, 1170, 1040 and 910 ms for 3, 2, 1 and 0 stars', () => {
    expect(
      [3, 2, 1, 0].map((n) => planResultTimeline(n as 0 | 1 | 2 | 3, 80, timing).settleMs),
    ).toEqual([1300, 1170, 1040, 910]);
  });

  it('lights the first `stars` stars and leaves the rest unlit', () => {
    expect(planResultTimeline(1, 45, timing).stars.map((s) => s.lit)).toEqual([true, false, false]);
  });

  it('celebrates for no more than 4 s, whatever the stars', () => {
    for (const n of [0, 1, 2, 3] as const) {
      expect(planResultTimeline(n, 5000, timing).endMs).toBeLessThanOrEqual(4000);
    }
  });

  it('sends one coin per coin of payout up to the cap, and at least one', () => {
    expect(planResultTimeline(2, 5, timing).coinStartMs).toHaveLength(5);
    expect(planResultTimeline(2, 500, timing).coinStartMs).toHaveLength(12);
    expect(planResultTimeline(0, 0, timing).coinStartMs).toHaveLength(1);
  });

  it('starts the coins at the settle moment, a step apart, and ends with the last landing', () => {
    const line = planResultTimeline(3, 120, timing);
    expect(line.coinStartMs[0]).toBe(1300);
    expect(line.coinStartMs[1]).toBe(1355);
    expect(line.endMs).toBe(1300 + 11 * 55 + 650);
  });

  it('with the values of feel.json keeps the approved etalon (STYLE §18.4) and the 4 s limit', async () => {
    const { loadFeelDefaults } = await import('../src/content');
    const feel = loadFeelDefaults();
    const real = {
      starsAtMs: feel.resultStarsAtMs,
      litStarMs: feel.resultStarMs,
      emptyStarMs: feel.resultEmptyStarMs,
      coinStepMs: feel.resultCoinStepMs,
      coinMs: feel.resultCoinMs,
      maxCoins: feel.resultMaxCoins,
    };
    expect(
      [3, 2, 1, 0].map((n) => planResultTimeline(n as 0 | 1 | 2 | 3, 80, real).settleMs),
    ).toEqual([1300, 1170, 1040, 910]);
    for (const n of [0, 1, 2, 3] as const)
      expect(planResultTimeline(n, 5000, real).endMs).toBeLessThanOrEqual(4000);
  });
});
