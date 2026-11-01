import type { Ads, PlatformSdk, ReloadLedger, SaveStore } from '../ports';

/** What the composition root takes from a set of adapters (Bridge in release, Dev* in dev). */
export interface Adapters {
  readonly saveStore: SaveStore;
  readonly platform: PlatformSdk;
  readonly ads: Ads;
  readonly reloads: ReloadLedger;
  /** Writes the save now, past any batching; the freeze guard calls it before a reload. */
  readonly flushSave: () => Promise<void>;
}
