import type { SaveStore } from '../ports';

export const SAVE_STORAGE_KEY = 'room-flip.save';

/** Dev/preview SaveStore. Release builds use the Playables saveData/loadData adapter instead. */
export class LocalStorageSaveStore implements SaveStore {
  private readonly storage: Storage | null;

  constructor(storage?: Storage) {
    this.storage = storage ?? LocalStorageSaveStore.browserStorage();
  }

  /** Reading `localStorage` itself throws when the browser blocks site data. */
  private static browserStorage(): Storage | null {
    try {
      return localStorage;
    } catch {
      return null;
    }
  }

  private require(): Storage {
    if (!this.storage) throw new Error('localStorage is unavailable');
    return this.storage;
  }

  load(): Promise<string | null> {
    try {
      return Promise.resolve(this.require().getItem(SAVE_STORAGE_KEY));
    } catch (error) {
      return Promise.reject(new Error('Save load failed', { cause: error }));
    }
  }

  save(raw: string): Promise<void> {
    try {
      this.require().setItem(SAVE_STORAGE_KEY, raw);
      return Promise.resolve();
    } catch (error) {
      return Promise.reject(new Error('Save write failed', { cause: error }));
    }
  }

  clear(): Promise<void> {
    try {
      this.require().removeItem(SAVE_STORAGE_KEY);
      return Promise.resolve();
    } catch (error) {
      return Promise.reject(new Error('Save clear failed', { cause: error }));
    }
  }
}
