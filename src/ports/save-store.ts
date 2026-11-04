/**
 * How soon a save must reach the store. `lazy`: a small change, the store may hold it back and
 * batch it with the next ones. `now`: a key moment (an order is finished, something is bought, a
 * rewarded ad paid out): written without waiting.
 */
export type SaveUrgency = 'now' | 'lazy';

/**
 * Persistence of the serialized save (JSON string; versioning and migrations live in application).
 * `save` may be called again before the previous call has resolved: the store keeps the order of
 * the calls, the latest one wins, and each promise settles once its data is written or has failed.
 */
export interface SaveStore {
  load(): Promise<string | null>;
  save(raw: string, urgency?: SaveUrgency): Promise<void>;
  clear(): Promise<void>;
  /** Writes what a batching store still holds back; stores that write at once need not have it. */
  flush?(): Promise<void>;
}
