import { describe, expect, it } from 'vitest';
import { DomainError } from '../src/domain/errors';
import type { Variant } from '../src/domain/content';
import { paletteId, recipeId, styleId, variantId, zoneId, roomTypeId } from '../src/domain/ids';
import {
  emotionFor,
  fitOf,
  payoutFor,
  pointsFor,
  resultEmotion,
  scoreOf,
  starsFor,
} from '../src/domain/rules';

const thresholds = [0.3, 0.6, 0.9] as const;
const multipliers = [0.5, 1, 1.5, 2] as const;

describe('scoring rules (TZ: score = sum of points / zones)', () => {
  it('score is points / total', () => {
    expect(scoreOf(3, 4)).toBe(0.75);
    expect(scoreOf(2.5, 5)).toBe(0.5);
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
    expect(emotionFor('primary')).toBe('happy');
    expect(emotionFor('secondary')).toBe('doubtful');
    expect(emotionFor('other')).toBe('unhappy');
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

describe('style fit', () => {
  const variant = (tier: 'standard' | 'premium', style?: string): Variant => {
    const base = {
      id: variantId('r/z_x'),
      zoneId: zoneId('z'),
      roomTypeId: roomTypeId('r'),
      recipeId: recipeId('r/z_x'),
    };
    return tier === 'premium'
      ? { ...base, tier, palette: paletteId('premium') }
      : { ...base, tier, palette: paletteId(style!), styleId: styleId(style!) };
  };
  const a = styleId('a');
  const b = styleId('b');

  it('favorite, "also likes" and the rest', () => {
    expect(fitOf(variant('standard', 'a'), a, b)).toBe('primary');
    expect(fitOf(variant('standard', 'b'), a, b)).toBe('secondary');
    expect(fitOf(variant('standard', 'c'), a, b)).toBe('other');
  });

  it('a premium variant fits as the favorite whoever the client is', () => {
    expect(fitOf(variant('premium'), a, b)).toBe('primary');
    expect(fitOf(variant('premium'), b, a)).toBe('primary');
  });

  it('points come from the scoring config', () => {
    const scoring = { primary: 1, secondary: 0.5, other: 0 };
    expect(
      ['primary', 'secondary', 'other'].map((f) => pointsFor(f as 'primary', scoring)),
    ).toEqual([1, 0.5, 0]);
  });
});
