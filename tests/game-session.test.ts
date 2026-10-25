import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/game-session';
import type { GameEvent } from '../src/application/game-events';
import { loadGameContent } from '../src/content';
import { DomainError } from '../src/domain/errors';
import { MemorySaveStore, S, SL, testContent, V } from './helpers/content';

async function start(store = new MemorySaveStore(), content = testContent()) {
  const game = await GameSession.create({ content, store });
  const events: GameEvent[] = [];
  game.subscribe((e) => events.push(e));
  return { game, store, events, content };
}

/** Cleans the active order and furnishes every zone with `style`. */
function playOrder(game: GameSession, style: string) {
  const session = game.activeOrder!;
  for (const room of session.rooms) {
    for (const task of room.tasks) game.reportCleaning(room.slotId, task.id, 1);
    for (const zone of room.roomType.zones) {
      game.selectVariant(room.slotId, V(`${room.roomType.id}/${zone.id}_${style}`));
    }
  }
}

describe('GameSession: a full order', () => {
  it('start -> clean -> furnish -> finish, with events in the order the scene needs them', async () => {
    const { game, events } = await start();
    const order = game.startOrder()!;
    expect(order.id).toBe('m1');
    playOrder(game, 'b');
    const result = game.finishOrder();
    expect(result).toMatchObject({ matched: 3, total: 3, stars: 3, payout: 200 });
    expect(game.balance).toBe(200);
    expect(game.ordersCompleted).toBe(1);
    expect(game.activeOrder).toBeNull();
    const types = events.map((e) => e.type);
    expect(types[0]).toBe('OrderStarted');
    expect(types).toContain('RoomCleaned');
    expect(types.indexOf('OrderFinished')).toBeLessThan(types.indexOf('WalletCredited'));
    expect(types.indexOf('TrialConsumed')).toBeLessThan(types.indexOf('RoomSlotCompleted'));
  });

  it('startOrder is idempotent while an order is in progress', async () => {
    const { game } = await start();
    const first = game.startOrder();
    expect(game.startOrder()).toBe(first);
    expect(game.peekNextOrder()).toBe(first);
  });

  it('commands without an order fail with a domain error', async () => {
    const { game } = await start();
    expect(() => game.finishOrder()).toThrow(DomainError);
    expect(() => game.selectVariant(SL('h1/r1'), V('r1/z1_a'))).toThrow(DomainError);
  });

  it('the street opens the next house after the last room, and finishes with null', async () => {
    const { game, events } = await start();
    const opened = () => events.filter((e) => e.type === 'HouseOpened').length;
    // m1 binds h1/r1; the generated order after it needs r1 again, but h1 still has r2.
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    expect(opened()).toBe(0);
    let guard = 0;
    while (game.startOrder() && guard++ < 20) {
      playOrder(game, 'a');
      game.finishOrder();
    }
    expect(opened()).toBe(1);
    expect(events.map((e) => e.type)).toContain('StreetCompleted');
    expect(game.startOrder()).toBeNull();
    expect(game.peekNextOrder()).toBeNull();
  });
});

describe('GameSession: catalog', () => {
  it('buys the offered style with the earned coins', async () => {
    const { game, events } = await start();
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    expect(events).toContainEqual({ type: 'StylePurchaseOffered', styleId: 'b', price: 100 });
    game.purchaseStyle(S('b'));
    expect(game.balance).toBe(100);
    expect(game.catalog.isStyleUnlocked(S('b'))).toBe(true);
  });

  it('refuses when the wallet is short and leaves everything as it was', async () => {
    const { game } = await start();
    expect(() => game.purchaseStyle(S('b'))).toThrow(DomainError);
    expect(game.catalog.isStyleUnlocked(S('b'))).toBe(false);
  });
});

describe('GameSession: autosave through SaveStore', () => {
  it('saves after commands and restores the same state', async () => {
    const { game, store, content } = await start();
    game.startOrder();
    const task = game.activeOrder!.rooms[0]!.tasks[0]!;
    game.reportCleaning(SL('h1/r1'), task.id, 1);
    await game.flush();

    const again = await GameSession.create({ content, store });
    expect(again.snapshot()).toEqual(game.snapshot());
    expect(again.activeOrder?.rooms[0]?.tasks[0]?.done).toBe(true);
    expect(again.startupNotices).toEqual([]);
  });

  it('does not write for every frame of cleaning progress', async () => {
    const { game, store } = await start();
    game.startOrder();
    await game.flush();
    let writes = 0;
    const save = store.save.bind(store);
    store.save = (raw) => (writes++, save(raw));
    const task = game.activeOrder!.rooms[0]!.tasks.find((t) => t.kind === 'stain')!;
    for (const p of [0.1, 0.2, 0.3, 0.4]) game.reportCleaning(SL('h1/r1'), task.id, p);
    await game.flush();
    expect(writes).toBe(0);
  });

  it('a finished order survives a restart', async () => {
    const { game, store, content } = await start();
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    await game.flush();
    const again = await GameSession.create({ content, store });
    expect(again.balance).toBe(200);
    expect(again.ordersCompleted).toBe(1);
    expect(again.activeOrder).toBeNull();
    expect(again.catalog.isTrialAvailable(S('b'))).toBe(false);
  });

  it('reports a failing store as an event instead of crashing the game', async () => {
    const { game, store, events } = await start();
    store.failWrites = true;
    game.startOrder();
    await game.flush();
    expect(events).toContainEqual({ type: 'SaveFailed', message: 'disk full' });
    store.failWrites = false;
    game.reportCleaning(SL('h1/r1'), game.activeOrder!.rooms[0]!.tasks[0]!.id, 1);
    await game.flush();
    expect(JSON.parse(store.raw!).activeOrder).not.toBeNull();
  });

  it('starts fresh and says so when the save is unreadable', async () => {
    const { game } = await start(new MemorySaveStore('{broken'));
    expect(game.balance).toBe(0);
    expect(game.startupNotices).toEqual([expect.objectContaining({ type: 'SaveDiscarded' })]);
  });

  it('drops only the active order when it points at removed content', async () => {
    const { game: first, store, content } = await start();
    first.startOrder();
    await first.flush();
    const raw = JSON.parse(store.raw!);
    raw.wallet.coins = 77;
    raw.activeOrder.order.rooms[0].roomTypeId = 'removed_room';
    store.raw = JSON.stringify(raw);
    const again = await GameSession.create({ content, store });
    expect(again.balance).toBe(77);
    expect(again.activeOrder).toBeNull();
    expect(again.startupNotices).toEqual([expect.objectContaining({ type: 'ActiveOrderDropped' })]);
  });

  it('reset wipes the store and the state', async () => {
    const { game, store } = await start();
    game.startOrder();
    await game.reset();
    expect(store.raw).toBeNull();
    expect(game.activeOrder).toBeNull();
    expect(game.ordersCompleted).toBe(0);
  });
});

describe('GameSession on the real content', () => {
  it('loads the v1 save fixture, active order included', async () => {
    const raw = readFileSync(new URL('./fixtures/save-v1.json', import.meta.url), 'utf8');
    const game = await GameSession.create({
      content: loadGameContent(),
      store: new MemorySaveStore(raw),
    });
    expect(game.startupNotices).toEqual([]);
    expect(game.balance).toBe(340);
    expect(game.catalog.isStyleUnlocked(S('loft'))).toBe(true);
    expect(game.activeOrder?.order.id).toBe('gen_2');
    expect(game.activeOrder?.rooms[0]?.tasks[1]?.progress).toBe(0.4);
  });
});
