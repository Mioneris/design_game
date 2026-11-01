import type { ReloadLedger } from '../../ports';

const RELOADS_KEY = 'roomflip.reloads';

/** Dev/preview ReloadLedger: the tab's sessionStorage, as the freeze guard always kept it. */
export class SessionReloadLedger implements ReloadLedger {
  read(): Promise<number[]> {
    try {
      const parsed: unknown = JSON.parse(sessionStorage.getItem(RELOADS_KEY) ?? '[]');
      return Promise.resolve(Array.isArray(parsed) ? (parsed as number[]) : []);
    } catch {
      return Promise.resolve([]);
    }
  }

  write(times: readonly number[]): Promise<void> {
    try {
      sessionStorage.setItem(RELOADS_KEY, JSON.stringify(times));
      return Promise.resolve();
    } catch (error) {
      return Promise.reject(new Error('Reload ledger write failed', { cause: error }));
    }
  }
}
