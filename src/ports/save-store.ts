/**
 * Persistence of the serialized save (JSON string; versioning and migrations live in application).
 * `save` may be called again before the previous call has resolved: the store keeps the order of
 * the calls, the latest one wins, and each promise settles once its data is written or has failed.
 */
export interface SaveStore {
  load(): Promise<string | null>;
  save(raw: string): Promise<void>;
  clear(): Promise<void>;
}
