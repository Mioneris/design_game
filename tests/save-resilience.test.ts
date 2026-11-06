import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/game-session';
import { CURRENT_SAVE_VERSION } from '../src/application/save/save-data';
import { SaveService } from '../src/application/save/save-service';
import {
  LocalStorageSaveStore,
  SAVE_STORAGE_KEY,
} from '../src/infrastructure/local-storage-save-store';
import { loadGameContent } from '../src/content';
import { MemorySaveStore, testContent, V } from './helpers/content';

const fixtureRaw = (version: number | string): string =>
  readFileSync(new URL(`./fixtures/save-v${version}.json`, import.meta.url), 'utf8');

/** A Storage that fails the way a full or blocked browser store does. */
function brokenStorage(failing: ('getItem' | 'setItem' | 'removeItem')[]): Storage {
  const data = new Map<string, string>();
  const maybeThrow = (name: (typeof failing)[number]): void => {
    if (failing.includes(name)) throw new DOMException('blocked', 'QuotaExceededError');
  };
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    key: () => null,
    getItem: (key) => {
      maybeThrow('getItem');
      return data.get(key) ?? null;
    },
    setItem: (key, value) => {
      maybeThrow('setItem');
      data.set(key, value);
    },
    removeItem: (key) => {
      maybeThrow('removeItem');
      data.delete(key);
    },
  };
}

describe('old saves on a device (frozen fixtures v1..v8)', () => {
  // Р7: a player of 0.1.3 in the middle of the old tutorial order (Anna, living room).
  it('the old first order slice_1 in progress is read and played to its end', async () => {
    const content = loadGameContent();
    const game = await GameSession.create({
      content,
      store: new MemorySaveStore(fixtureRaw('8-slice1')),
    });
    expect(game.takeSaveAlert()).toBeNull();
    const session = game.activeOrder!;
    expect(session.order.id).toBe('slice_1');
    expect(game.firstOrderActive).toBe(true);
    const room = session.rooms[0]!;
    expect(room.roomType.id).toBe('living');
    const view = game.roomView(room.slotId);
    expect(view.wishStyleId).toBe('scandi');
    expect(view.wishKey).toBe('order.wish');
    for (const task of room.tasks) game.reportCleaning(room.slotId, task.id, 1);
    for (const zone of room.roomType.zones) {
      game.selectVariant(room.slotId, V(`living/${zone.id}_scandi`));
    }
    const result = game.finishOrder();
    expect(result).toMatchObject({ total: 7, matched: 7, stars: 3 });
    expect(game.firstOrderActive).toBe(false);
    // The next manual order is the kitchen of Р6a, as it was.
    expect(game.peekNextOrder()?.id).toBe('slice_2');
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('v%i loads into the current format', async (version) => {
    const outcome = await new SaveService(new MemorySaveStore(fixtureRaw(version))).load();
    expect(outcome.kind).toBe('loaded');
    if (outcome.kind === 'loaded') expect(outcome.data.version).toBe(CURRENT_SAVE_VERSION);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('v%i starts a game session with its progress', async (v) => {
    const game = await GameSession.create({
      content: testContent(),
      store: new MemorySaveStore(fixtureRaw(v)),
    });
    expect(game.takeSaveAlert()).toBeNull();
  });

  it('a save written by the current build is read back unchanged', async () => {
    const store = new MemorySaveStore(fixtureRaw(1));
    const first = await new SaveService(store).load();
    if (first.kind !== 'loaded') throw new Error('fixture not loaded');
    await new SaveService(store).save(first.data);
    expect(await new SaveService(store).load()).toEqual(first);
  });
});

describe('empty and broken saves', () => {
  it.each(['', '   ', '\n'])('treats %j as nothing saved, without an alert', async (raw) => {
    const game = await GameSession.create({
      content: testContent(),
      store: new MemorySaveStore(raw),
    });
    expect(game.startupNotices).toEqual([]);
    expect(game.takeSaveAlert()).toBeNull();
  });

  it('tells the player once that a damaged save was dropped', async () => {
    const game = await GameSession.create({
      content: testContent(),
      store: new MemorySaveStore('{broken'),
    });
    expect(game.takeSaveAlert()).toBe('discarded');
    expect(game.takeSaveAlert()).toBeNull();
  });

  it('a save from a newer build is dropped, not crashed on', async () => {
    const raw = JSON.stringify({ ...JSON.parse(fixtureRaw(8)), version: CURRENT_SAVE_VERSION + 1 });
    const game = await GameSession.create({
      content: testContent(),
      store: new MemorySaveStore(raw),
    });
    expect(game.takeSaveAlert()).toBe('discarded');
  });
});

describe('a store that fails', () => {
  it('a store that cannot be read starts a fresh game and alerts', async () => {
    const store = new MemorySaveStore();
    store.load = () => Promise.reject(new Error('storage blocked'));
    const game = await GameSession.create({ content: testContent(), store });
    expect(game.startupNotices).toEqual([{ type: 'SaveFailed', message: 'storage blocked' }]);
    expect(game.takeSaveAlert()).toBe('failed');
    expect(game.balance).toBe(0);
  });

  it('reports a streak of failed writes once, and again after a write went through', async () => {
    const store = new MemorySaveStore();
    const game = await GameSession.create({ content: testContent(), store });
    const failures: string[] = [];
    game.subscribe((e) => e.type === 'SaveFailed' && failures.push(e.message));
    game.startOrder();
    const room = game.activeOrder!.rooms[0]!;
    for (const task of room.tasks) game.reportCleaning(room.slotId, task.id, 1);
    const zone = room.roomType.zones[0]!;
    // Alternating two styles guarantees that every pick is a change that gets saved.
    let flip = false;
    const pick = async (): Promise<void> => {
      flip = !flip;
      game.selectVariant(room.slotId, V(`${room.roomType.id}/${zone.id}_${flip ? 'a' : 'b'}`));
      await game.flush();
    };

    store.failWrites = true;
    await pick();
    await pick();
    expect(failures).toHaveLength(1);
    expect(game.takeSaveAlert()).toBe('failed');
    expect(game.takeSaveAlert()).toBeNull();

    store.failWrites = false;
    await pick();
    store.failWrites = true;
    await pick();
    expect(failures).toHaveLength(2);
  });
});

describe('LocalStorageSaveStore', () => {
  it('round-trips and clears', async () => {
    const store = new LocalStorageSaveStore(brokenStorage([]));
    expect(await store.load()).toBeNull();
    await store.save('{"a":1}');
    expect(await store.load()).toBe('{"a":1}');
    await store.clear();
    expect(await store.load()).toBeNull();
  });

  it('turns a full or blocked storage into a rejected promise, never a throw', async () => {
    const store = new LocalStorageSaveStore(brokenStorage(['getItem', 'setItem', 'removeItem']));
    await expect(store.load()).rejects.toThrow('Save load failed');
    await expect(store.save('x')).rejects.toThrow('Save write failed');
    await expect(store.clear()).rejects.toThrow('Save clear failed');
  });

  it('survives a browser that throws on touching localStorage at all', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('denied', 'SecurityError');
      },
    });
    try {
      const store = new LocalStorageSaveStore();
      await expect(store.load()).rejects.toThrow('Save load failed');
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it('keeps its key', () => {
    expect(SAVE_STORAGE_KEY).toBe('room-flip.save');
  });
});

describe('cleaning progress and the page going to the background', () => {
  it('is written by saveNow, not by every stroke, and only once', async () => {
    const store = new MemorySaveStore();
    const game = await GameSession.create({ content: testContent(), store });
    game.startOrder();
    await game.flush();
    const writes: string[] = [];
    const save = store.save.bind(store);
    store.save = (raw) => {
      writes.push(raw);
      return save(raw);
    };
    const room = game.activeOrder!.rooms[0]!;
    game.reportCleaning(room.slotId, room.tasks[0]!.id, 0.5);
    await game.flush();
    expect(writes).toHaveLength(0);
    game.saveNow();
    game.saveNow();
    await game.flush();
    expect(writes).toHaveLength(1);
    expect(JSON.stringify(JSON.parse(writes[0]!).activeOrder)).toContain('0.5');
  });

  it('comes back after a restart with the progress that was written on hiding', async () => {
    const store = new MemorySaveStore();
    const first = await GameSession.create({ content: testContent(), store });
    first.startOrder();
    const room = first.activeOrder!.rooms[0]!;
    first.reportCleaning(room.slotId, room.tasks[0]!.id, 0.5);
    first.saveNow();
    await first.flush();

    const second = await GameSession.create({ content: testContent(), store });
    expect(second.takeSaveAlert()).toBeNull();
    const task = second.roomView(room.slotId).tasks[0]!;
    expect(task.progress).toBeCloseTo(0.5, 5);
    expect(task.done).toBe(false);
  });

  it('does nothing when nothing changed', async () => {
    const store = new MemorySaveStore();
    const game = await GameSession.create({ content: testContent(), store });
    game.saveNow();
    await game.flush();
    expect(store.raw).toBeNull();
  });
});
