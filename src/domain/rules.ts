import type { Economy, Variant } from './content';
import type { Coins, Emotion, Stars, StyleId } from './ids';
import { DomainError } from './errors';

/** How a chosen variant sits with the client: favorite style, "also likes", or neither. */
export type StyleFit = 'premium' | 'primary' | 'secondary' | 'other';

/** A premium look of the favorite style earns the bonus; premium of another style is just that style. */
export function fitOf(variant: Variant, primary: StyleId, secondary: StyleId): StyleFit {
  if (variant.styleId === primary) return variant.tier === 'premium' ? 'premium' : 'primary';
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

/**
 * What the streak of a run adds to an order's payout (Р7): the `streak`-th order in a row is paid
 * times `multipliers[streak - 1]` (the last one past the end), the bonus being the part above 1,
 * rounded down. It is counted before the rewarded ×2, which then doubles it too.
 */
export function streakBonus(payout: Coins, streak: number, multipliers: readonly number[]): Coins {
  if (multipliers.length === 0) return 0;
  const index = Math.min(Math.max(1, Math.floor(streak)), multipliers.length) - 1;
  const multiplier = multipliers[index] ?? 1;
  return Math.max(0, Math.floor(payout * multiplier + 1e-9) - payout);
}

/**
 * What the rewarded ad adds on top of the payout already paid: with a multiplier of 2 the extra
 * payout equals the payout. Rounded down; zero means nothing to pay.
 */
export function rewardBonus(payout: Coins, multiplier: number): Coins {
  return Math.max(0, Math.floor(payout * (multiplier - 1)));
}

/** Client reaction to a single choice (TZ hypothesis: the face is the main feedback). */
export function emotionFor(fit: StyleFit): Emotion {
  if (fit === 'premium') return 'delighted';
  if (fit === 'primary') return 'happy';
  return fit === 'secondary' ? 'doubtful' : 'unhappy';
}

/** Emotion on the result screen. */
export function resultEmotion(stars: Stars): Emotion {
  if (stars === 3) return 'delighted';
  if (stars === 0) return 'unhappy';
  return stars === 1 ? 'neutral' : 'happy';
}

/**
 * Resting mood from the points of the zones chosen so far: their mean as a share of the best score,
 * a zone counting no more than `primary` (the premium bonus does not show on the face), rounded to
 * the nearest of the three (1 happy, 0.5 doubtful, 0 unhappy). No choice yet: neutral.
 * Computed from the current choices, so it needs no storage and survives a reload.
 */
export function moodFor(
  points: readonly number[],
  scoring: Economy['scoring'],
  thresholds: Economy['emotion'],
): Emotion {
  if (points.length === 0) return 'neutral';
  const mean = points.reduce((sum, p) => sum + Math.min(p, scoring.primary), 0) / points.length;
  const share = mean / scoring.primary;
  if (share >= thresholds.happyFrom) return 'happy';
  return share >= thresholds.doubtfulFrom ? 'doubtful' : 'unhappy';
}
