import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MIGRATIONS,
  migrate,
  SaveVersionError,
  type Migration,
} from '../src/application/save/migrations';
import {
  CURRENT_SAVE_VERSION,
  parseSaveV1,
  SaveFormatError,
} from '../src/application/save/save-data';
import { SaveService } from '../src/application/save/save-service';
import { MemorySaveStore } from './helpers/content';

// Fixture is mutated by path to build broken saves.
type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const fixture = (): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL('./fixtures/save-v1.json', import.meta.url), 'utf8'));

describe('migration chain (T3)', () => {
  it('every version below the current one has a migration', () => {
    for (let v = 1; v < CURRENT_SAVE_VERSION; v++) expect(MIGRATIONS[v]).toBeTypeOf('function');
  });

  it('leaves current-version data untouched', () => {
    const data = fixture();
    expect(migrate(data, CURRENT_SAVE_VERSION)).toEqual(data);
  });

  // Synthetic chain: proves the runner; real migrations get their own tests when v2 appears.
  const chain: Record<number, Migration> = {
    1: (d) => ({ ...d, coins: d['coins'] }), // v1 -> v2: copy
    2: (d) => ({ ...d, gold: d['coins'], coins: undefined }), // v2 -> v3: rename
  };

  it('applies steps in order and stamps the version after each', () => {
    const out = migrate({ version: 1, coins: 5 }, 3, chain);
    expect(out).toMatchObject({ version: 3, gold: 5 });
  });

  it('does not mutate the input', () => {
    const input = { version: 1, coins: 5 };
    migrate(input, 3, chain);
    expect(input).toEqual({ version: 1, coins: 5 });
  });

  it('refuses a save from a newer build', () => {
    expect(() => migrate({ version: 4 }, 3, chain)).toThrow(SaveVersionError);
  });

  it('fails loudly on a gap in the chain', () => {
    expect(() => migrate({ version: 1 }, 3, { 2: chain[2]! })).toThrowError(/from version 1/);
  });

  it.each([{}, { version: 0 }, { version: 1.5 }, { version: '1' }])(
    'rejects bad version %j',
    (data) => {
      expect(() => migrate(data, 1)).toThrow(SaveFormatError);
    },
  );
});

describe('parseSaveV1', () => {
  it('accepts the v1 fixture as is', () => {
    const parsed = parseSaveV1(fixture());
    expect(parsed.wallet.coins).toBe(340);
    expect(parsed.activeOrder?.rooms[0]?.tasks).toHaveLength(2);
    expect(JSON.parse(JSON.stringify(parsed))).toEqual(fixture());
  });

  it('accepts a save without an active order', () => {
    expect(parseSaveV1({ ...fixture(), activeOrder: null }).activeOrder).toBeNull();
  });

  const broken: [string, (d: Json) => void][] = [
    ['negative coins', (d) => (d['wallet'].coins = -1)],
    ['fractional coins', (d) => (d['wallet'].coins = 1.5)],
    ['missing catalog list', (d) => delete d['catalog'].usedTrials],
    ['non-string style id', (d) => (d['catalog'].unlockedStyles = [1])],
    ['bad task kind', (d) => (d['activeOrder'].rooms[0].tasks[0].kind = 'dust')],
    ['progress above 1', (d) => (d['activeOrder'].rooms[0].tasks[0].progress = 2)],
    ['selection not a pair', (d) => (d['activeOrder'].rooms[0].selections = [['z1']])],
    ['missing street', (d) => delete d['street']],
    ['order counter negative', (d) => (d['ordersCompleted'] = -3)],
  ];
  it.each(broken)('rejects %s', (_name, mutate) => {
    const data = fixture() as Json;
    mutate(data);
    expect(() => parseSaveV1(data)).toThrow(SaveFormatError);
  });
});

describe('SaveService over the SaveStore port', () => {
  it('reports an empty store', async () => {
    expect(await new SaveService(new MemorySaveStore()).load()).toEqual({ kind: 'none' });
  });

  it('round-trips a save through the store', async () => {
    const store = new MemorySaveStore();
    const service = new SaveService(store);
    const data = parseSaveV1(fixture());
    await service.save(data);
    expect(JSON.parse(store.raw!)).toEqual(fixture());
    expect(await service.load()).toEqual({ kind: 'loaded', data });
  });

  it.each([
    ['not JSON', '{oops'],
    ['not an object', '[1]'],
    ['newer version', JSON.stringify({ ...fixture(), version: 99 })],
    ['wrong shape', JSON.stringify({ version: 1 })],
  ])('discards %s instead of throwing', async (_name, raw) => {
    const outcome = await new SaveService(new MemorySaveStore(raw)).load();
    expect(outcome.kind).toBe('discarded');
  });

  it('lets store failures through: the caller decides what to do', async () => {
    const store = new MemorySaveStore();
    store.load = () => Promise.reject(new Error('storage blocked'));
    await expect(new SaveService(store).load()).rejects.toThrow('storage blocked');
  });

  it('clear empties the store', async () => {
    const store = new MemorySaveStore('{}');
    await new SaveService(store).clear();
    expect(store.raw).toBeNull();
  });
});
