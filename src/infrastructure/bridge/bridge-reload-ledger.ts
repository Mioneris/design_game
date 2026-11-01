import type { ReloadLedger } from '../../ports';
import type { BridgeLike } from './bridge-like';
import { storedString } from './bridge-save-store';

/** Its own key, apart from the save: the save format (T3) stays as it was (R7). */
export const BRIDGE_RELOADS_KEY = 'room-flip.reloads';

/** ReloadLedger over `bridge.storage`: a few numbers, written only when the guard reloads the page. */
export class BridgeReloadLedger implements ReloadLedger {
  constructor(private readonly bridge: BridgeLike) {}

  async read(): Promise<number[]> {
    const raw = storedString(
      await this.bridge.storage.get([BRIDGE_RELOADS_KEY], false),
      BRIDGE_RELOADS_KEY,
    );
    if (raw === null) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((t): t is number => typeof t === 'number') : [];
    } catch {
      return [];
    }
  }

  write(times: readonly number[]): Promise<void> {
    return this.bridge.storage.set([BRIDGE_RELOADS_KEY], [JSON.stringify(times)]);
  }
}
