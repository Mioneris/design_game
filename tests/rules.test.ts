import { describe, expect, it } from 'vitest';
import { DomainError } from '../src/domain/errors';
import { emotionFor, payoutFor, resultEmotion, scoreOf, starsFor } from '../src/domain/rules';

const thresholds = [0.3, 0.6, 0.9] as const;
const multipliers = [0.5, 1, 1.5, 2] as const;

describe('scoring rules (TZ: score = share of matching zones)', () => {
  it('score is matched / total', () => {
    expect(scoreOf(3, 4)).toBe(0.75);
    expect(scoreOf(0, 7)).toBe(0);
  });

  it('rejects an order without zones', () => {
    expect(() => scoreOf(0, 0)).toThrow(DomainError);
  });

  it.each([
    [0, 0],
    [0.29, 0],
    [0.3, 1],
    [0.59, 1],
    [0.6, 2],
    [0.89, 2],
    [0.9, 3],
    [1, 3],
  ])('score %s gives %s stars at the thresholds from the config', (score, stars) => {
    expect(starsFor(score, thresholds)).toBe(stars);
  });

  it('follows whatever thresholds the config gives', () => {
    expect(starsFor(0.5, [0.1, 0.2, 0.3])).toBe(3);
  });
});

describe('payout = base x star multiplier, any result pays', () => {
  it.each([
    [100, 0, 50],
    [100, 1, 100],
    [100, 2, 150],
    [100, 3, 200],
  ] as const)('base %s at %s stars pays %s', (base, stars, expected) => {
    expect(payoutFor(base, stars, multipliers)).toBe(expected);
  });

  it('rounds down but never pays less than 1', () => {
    expect(payoutFor(101, 0, multipliers)).toBe(50);
    expect(payoutFor(1, 0, multipliers)).toBe(1);
  });
});

describe('emotions', () => {
  it('reacts to a single choice', () => {
    expect(emotionFor(true)).toBe('happy');
    expect(emotionFor(false)).toBe('unhappy');
  });

  it('maps stars to the result face', () => {
    expect([0, 1, 2, 3].map((s) => resultEmotion(s as 0 | 1 | 2 | 3))).toEqual([
      'unhappy',
      'neutral',
      'happy',
      'delighted',
    ]);
  });
});
