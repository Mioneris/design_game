import type { AdTrace } from '../application/ad-trace';
import type { Ads, Analytics, PlatformSdk, ReloadLedger, SaveStore } from '../ports';

/** What the composition root takes from a set of adapters (Bridge in release, Dev* in dev). */
export interface Adapters {
  readonly saveStore: SaveStore;
  readonly platform: PlatformSdk;
  readonly ads: Ads;
  /** Progress and performance events (Bridge in release, the dev journal in dev, Р6c). */
  readonly analytics: Analytics;
  /** The journal of ads (console and dev panel). */
  readonly adTrace: AdTrace;
  readonly reloads: ReloadLedger;
  /** Writes the save now, past any batching; the freeze guard calls it before a reload. */
  readonly flushSave: () => Promise<void>;
}
