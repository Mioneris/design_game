import { SaveFormatError } from './save-data';

type Json = Record<string, unknown>;

/** Lifts a save from version N to N + 1. Pure: returns a new object, never mutates the input. */
export type Migration = (data: Json) => Json;

/**
 * Migration chain (T3), keyed by the version it starts from. v1 is the first format, so the
 * chain is empty until v2 exists; every entry added here needs a test in tests/save.test.ts.
 */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

export class SaveVersionError extends SaveFormatError {
  constructor(
    message: string,
    readonly version: number,
  ) {
    super(message);
    this.name = 'SaveVersionError';
  }
}

export function migrate(
  data: Json,
  target: number,
  chain: Readonly<Record<number, Migration>> = MIGRATIONS,
): Json {
  const version = data['version'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new SaveFormatError('save.version: expected a positive integer');
  }
  if (version > target) {
    throw new SaveVersionError(
      `Save version ${version} is newer than supported ${target}`,
      version,
    );
  }
  let current = data;
  for (let v = version; v < target; v++) {
    const step = chain[v];
    if (!step) throw new SaveVersionError(`No migration from version ${v}`, v);
    current = { ...step(current), version: v + 1 };
  }
  return current;
}
