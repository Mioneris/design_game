import type { Economy } from './content';
import type { Coins, Emotion, Stars } from './ids';
import { DomainError } from './errors';

/** Share of zones whose chosen variant matches the client's style. */
export function scoreOf(matched: number, total: number): number {
  if (total <= 0) throw new DomainError('INVALID_ARGUMENT', 'Order has no zones to score');
  return matched / total;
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
export function emotionFor(matchesWish: boolean): Emotion {
  return matchesWish ? 'happy' : 'unhappy';
}

/** Emotion on the result screen. */
export function resultEmotion(stars: Stars): Emotion {
  if (stars === 3) return 'delighted';
  if (stars === 0) return 'unhappy';
  return stars === 1 ? 'neutral' : 'happy';
}
