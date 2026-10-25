/** Persistence of the serialized save (JSON string; versioning and migrations live in application). */
export interface SaveStore {
  load(): Promise<string | null>;
  save(raw: string): Promise<void>;
  clear(): Promise<void>;
}
