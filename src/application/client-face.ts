import type { Emotion } from '../domain/ids';

/**
 * The face of the client: the reaction to a pick is held for `reactHoldMs`, then the face goes
 * back to the mood of all current choices (`RoomView.mood`). A new pick restarts the hold; going
 * to another zone does not touch it. It keeps no clock: the caller passes `now` (ms, any origin).
 */
export class ClientFace {
  private reaction: { readonly emotion: Emotion; readonly at: number } | null = null;

  constructor(private readonly holdMs: () => number) {}

  /** A pick happened at `now`: show its reaction, counting the hold anew. */
  react(emotion: Emotion, now: number): void {
    this.reaction = { emotion, at: now };
  }

  /** What to show at `now`: the reaction while it is held, else `mood`. */
  current(mood: Emotion, now: number): Emotion {
    return this.remainingMs(now) > 0 && this.reaction ? this.reaction.emotion : mood;
  }

  /** Time left until the face returns to the mood; 0 when it already shows the mood. */
  remainingMs(now: number): number {
    if (!this.reaction) return 0;
    return Math.max(0, this.reaction.at + this.holdMs() - now);
  }

  /** A new order or room: nothing is held. */
  reset(): void {
    this.reaction = null;
  }
}
