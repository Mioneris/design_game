import { AdTrace } from '../../application/ad-trace';
import type { Adapters } from '../adapters';
import { tracePage } from '../trace-page';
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
  const adTrace = new AdTrace();
  tracePage(adTrace);
  return {
    saveStore,
    adTrace,
    platform: new DevPlatform(saveStore),
    ads: new DevAds(adTrace),
    reloads: new SessionReloadLedger(),
    flushSave: () => Promise.resolve(),
  };
}
