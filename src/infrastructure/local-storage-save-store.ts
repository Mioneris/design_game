import type { SaveStore } from '../ports';

export const SAVE_STORAGE_KEY = 'room-flip.save';

/** Dev/preview SaveStore. Release builds use the Playables saveData/loadData adapter instead. */
export class LocalStorageSaveStore implements SaveStore {
  constructor(private readonly storage: Storage = localStorage) {}

  load(): Promise<string | null> {
    try {
      return Promise.resolve(this.storage.getItem(SAVE_STORAGE_KEY));
    } catch (error) {
      return Promise.reject(new Error('Save load failed', { cause: error }));
    }
  }

  save(raw: string): Promise<void> {
    try {
      this.storage.setItem(SAVE_STORAGE_KEY, raw);
      return Promise.resolve();
    } catch (error) {
      return Promise.reject(new Error('Save write failed', { cause: error }));
    }
  }

  clear(): Promise<void> {
    try {
      this.storage.removeItem(SAVE_STORAGE_KEY);
      return Promise.resolve();
    } catch (error) {
      return Promise.reject(new Error('Save clear failed', { cause: error }));
    }
  }
}
