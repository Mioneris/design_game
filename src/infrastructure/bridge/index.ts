import { AdTrace } from '../../application/ad-trace';
import type { Adapters } from '../adapters';
import { tracePage } from '../trace-page';
import { BridgeAds } from './bridge-ads';
import { BridgeAnalytics, setGameVersion } from './bridge-analytics';
import { BRIDGE_EVENT, type BridgeRuntime } from './bridge-like';
import { BridgePlatform } from './bridge-platform';
import { BridgeReloadLedger } from './bridge-reload-ledger';
import { BridgeSaveStore } from './bridge-save-store';
import { connectBridge } from './connect-bridge';

/**
 * Release adapters. The `bridge` global comes from `playgama-bridge.js`, which the Vite plugin puts
 * first in `<head>`; initialization is the first thing the game does (required step S2). The game
 * version goes on the analytics batches right after it (Р6c).
 */
export async function createBridgeAdapters(gameVersion: string): Promise<Adapters> {
  const { default: bridge } = await import('@playgama/bridge');
  const runtime = await connectBridge(() => bridge as unknown as BridgeRuntime);
  setGameVersion(runtime, gameVersion);
  const saveStore = new BridgeSaveStore(runtime);
  const adTrace = new AdTrace();
  // The journal of ads hears the platform's pause and sound all the time, not only during an ad.
  runtime.platform.on(BRIDGE_EVENT.pauseState, (paused) =>
    adTrace.write(`platform pause ${paused}`),
  );
  runtime.platform.on(BRIDGE_EVENT.audioState, (on) => adTrace.write(`platform audio ${on}`));
  tracePage(adTrace);
  return {
    saveStore,
    adTrace,
    platform: new BridgePlatform(runtime, saveStore),
    ads: new BridgeAds(runtime, { beforeShow: () => saveStore.flush(), trace: adTrace }),
    analytics: new BridgeAnalytics(runtime),
    reloads: new BridgeReloadLedger(runtime),
    flushSave: () => saveStore.flush(),
  };
}
