import type { Adapters } from '../adapters';
import { BridgeAds } from './bridge-ads';
import type { BridgeRuntime } from './bridge-like';
import { BridgePlatform } from './bridge-platform';
import { BridgeReloadLedger } from './bridge-reload-ledger';
import { BridgeSaveStore } from './bridge-save-store';
import { connectBridge } from './connect-bridge';

/**
 * Release adapters. The `bridge` global comes from `playgama-bridge.js`, which the Vite plugin puts
 * first in `<head>`; initialization is the first thing the game does (required step S2).
 */
export async function createBridgeAdapters(): Promise<Adapters> {
  const { default: bridge } = await import('@playgama/bridge');
  const runtime = await connectBridge(() => bridge as unknown as BridgeRuntime);
  const saveStore = new BridgeSaveStore(runtime);
  return {
    saveStore,
    platform: new BridgePlatform(runtime, saveStore),
    ads: new BridgeAds(runtime, { beforeShow: () => saveStore.flush() }),
    reloads: new BridgeReloadLedger(runtime),
    flushSave: () => saveStore.flush(),
  };
}
