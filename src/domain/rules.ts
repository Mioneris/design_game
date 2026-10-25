import type { Economy, Variant } from './content';
import type { Coins, Emotion, Stars, StyleId } from './ids';
import { DomainError } from './errors';

/** How a chosen variant sits with the client: favorite style, "also likes", or neither. */
export type StyleFit = 'primary' | 'secondary' | 'other';

/** Premium variants have no style and fit every client as their favorite. */
export function fitOf(variant: Variant, primary: StyleId, secondary: StyleId): StyleFit {
  if (variant.tier === 'premium') return 'primary';
  if (variant.styleId === primary) return 'primary';
  return variant.styleId === secondary ? 'secondary' : 'other';
}

export function pointsFor(fit: StyleFit, scoring: Economy['scoring']): number {
  return scoring[fit];
}

/** Mean of the points over all zones of the order. */
export function scoreOf(points: number, total: number): number {
  if (total <= 0) throw new DomainError('INVALID_ARGUMENT', 'Order has no zones to score');
  return points / total;
}

export function starsFor(score: number, thresholds: Economy['stars']['thresholds']): Stars {
  if (score >= thresholds[2]) return 3;
  if (score >= thresholds[1]) return 2;
  if (score >= thresholds[0]) return 1;
  return 0;
}

/** Base x star multiplier, rounded down, never below 1: any result earns coins. */
export function payoutFor(
  basePayout: Coins,
  stars: Stars,
  multipliers: Economy['stars']['multipliers'],
): Coins {
  return Math.max(1, Math.floor(basePayout * multipliers[stars]));
}

/** Client reaction to a single choice (TZ hypothesis: the face is the main feedback). */
export function emotionFor(fit: StyleFit): Emotion {
  if (fit === 'primary') return 'happy';
  return fit === 'secondary' ? 'doubtful' : 'unhappy';
}

/** Emotion on the result screen. */
export function resultEmotion(stars: Stars): Emotion {
  if (stars === 3) return 'delighted';
  if (stars === 0) return 'unhappy';
  return stars === 1 ? 'neutral' : 'happy';
}
