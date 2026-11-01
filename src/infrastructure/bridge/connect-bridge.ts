import type { BridgeLike, BridgeRuntime } from './bridge-like';
import { createOfflineBridge } from './offline-bridge';

/** A Bridge that has not answered by now is given up on: the game starts without the platform. */
export const INIT_TIMEOUT_MS = 8000;

/**
 * Starts the Bridge (required step S2: before any other call). A failure, a missing global or a
 * silent Bridge never stops the game: it starts on the offline stand-in and says so in the console.
 */
export async function connectBridge(
  getBridge: () => BridgeRuntime,
  timeoutMs: number = INIT_TIMEOUT_MS,
): Promise<BridgeLike> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const bridge = getBridge();
    await Promise.race([
      bridge.initialize(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Bridge did not start in ${timeoutMs} ms`)),
          timeoutMs,
        );
      }),
    ]);
    return bridge;
  } catch (error) {
    console.warn('[bridge] initialization failed, playing without the platform', error);
    return createOfflineBridge();
  } finally {
    clearTimeout(timer);
  }
}
