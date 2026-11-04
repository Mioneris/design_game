import type { SaveStore, SaveUrgency } from '../../ports';
import { migrate } from './migrations';
import { CURRENT_SAVE_VERSION, parseSave, SaveFormatError, type SaveData } from './save-data';

export type LoadOutcome =
  | { readonly kind: 'none' }
  | { readonly kind: 'loaded'; readonly data: SaveData }
  /** Stored data was unreadable or from a newer build; the caller starts fresh. */
  | { readonly kind: 'discarded'; readonly reason: string };

/** Versioned persistence over the SaveStore port (T2, T3). */
export class SaveService {
  constructor(private readonly store: SaveStore) {}

  async load(): Promise<LoadOutcome> {
    const raw = await this.store.load();
    // An empty string is what a wiped store can hand back: nothing saved, not a broken save.
    if (raw === null || raw.trim() === '') return { kind: 'none' };
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new SaveFormatError('save: expected object');
      }
      const migrated = migrate(parsed as Record<string, unknown>, CURRENT_SAVE_VERSION);
      return { kind: 'loaded', data: parseSave(migrated) };
    } catch (error) {
      if (error instanceof SaveFormatError || error instanceof SyntaxError) {
        return { kind: 'discarded', reason: error.message };
      }
      throw error;
    }
  }

  save(data: SaveData, urgency: SaveUrgency = 'lazy'): Promise<void> {
    return this.store.save(JSON.stringify(data), urgency);
  }

  /** Asks a batching store to write what it holds back; a store that writes at once has nothing. */
  flush(): Promise<void> {
    return this.store.flush?.() ?? Promise.resolve();
  }

  clear(): Promise<void> {
    return this.store.clear();
  }
}
