import type { Analytics, AnalyticsData } from '../../ports';
import type { BridgeLike } from './bridge-like';

/**
 * Analytics through Bridge (R8 changed 05.11.2026, Р6c): `analytics.send` queues the event and
 * Bridge sends its batches itself, on the Playgama platform only (`sendAnalyticsEvents: false`,
 * docs/PLAYABLES.md В.2). Whatever Bridge does wrong is swallowed: analytics never break the game.
 */
export class BridgeAnalytics implements Analytics {
  constructor(private readonly bridge: Pick<BridgeLike, 'analytics'>) {}

  track(name: string, data: AnalyticsData): void {
    try {
      const sent: unknown = this.bridge.analytics.send(name, { ...data });
      // `send` is synchronous in 2.4.0; a later version returning a promise must not leak a rejection.
      if (sent instanceof Promise) sent.catch(() => undefined);
    } catch {
      /* analytics are lost, the game goes on */
    }
  }
}

/** Puts the game version on every analytics batch; a Bridge without the setter is left alone. */
export function setGameVersion(bridge: Pick<BridgeLike, 'gameVersion'>, version: string): void {
  try {
    bridge.gameVersion = version;
  } catch {
    /* the batches go without the version */
  }
}
