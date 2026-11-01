import type { Adapters } from '../adapters';
import { LocalStorageSaveStore } from '../local-storage-save-store';
import { DevAds } from './dev-ads';
import { DevPlatform } from './dev-platform';
import { SessionReloadLedger } from './session-reload-ledger';

export interface DevAdapters extends Adapters {
  readonly platform: DevPlatform;
  readonly ads: DevAds;
}

/** Development and preview adapters; the dev panel drives `platform` and `ads`. */
export function createDevAdapters(): DevAdapters {
  const saveStore = new LocalStorageSaveStore();
  return {
    saveStore,
    platform: new DevPlatform(saveStore),
    ads: new DevAds(),
    reloads: new SessionReloadLedger(),
    flushSave: () => Promise.resolve(),
  };
}
