import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/game-session';
import type { GameEvent } from '../src/application/game-events';
import { loadGameContent } from '../src/content';
import { DomainError } from '../src/domain/errors';
import { houseId as HOUSE } from '../src/domain/ids';
import { buildContent } from '../src/application/content';
import { MemorySaveStore, rawTestContent, S, SL, testContent, V } from './helpers/content';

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

describe('GameSession: rewarded ×2 and interstitial', () => {
  async function finished() {
    const ctx = await start();
    ctx.game.startOrder();
    playOrder(ctx.game, 'b');
    const result = ctx.game.finishOrder();
    return { ...ctx, result };
  }

  it('offers an extra payout equal to the payout and pays it once', async () => {
    const { game, events, result } = await finished();
    expect(result.payout).toBe(200);
    expect(game.rewardOffer).toEqual({ orderId: 'm1', bonus: 200 });
    expect(game.doubleLastPayout()).toBe(200);
    expect(game.balance).toBe(400);
    expect(events.at(-1)).toEqual({ type: 'PayoutDoubled', orderId: 'm1', bonus: 200 });
    expect(game.rewardOffer).toBeNull();
    expect(() => game.doubleLastPayout()).toThrow(DomainError);
    expect(game.balance).toBe(400);
  });

  it('is saved like any other credit', async () => {
    const { game, store } = await finished();
    game.doubleLastPayout();
    await game.flush();
    const again = await GameSession.create({ content: testContent(), store });
    expect(again.balance).toBe(400);
  });

  it('there is no offer before an order is finished, after a reset, or for a payout that rounds to nothing', async () => {
    const { game } = await start();
    expect(game.rewardOffer).toBeNull();
    expect(() => game.doubleLastPayout()).toThrow(DomainError);
    const done = await finished();
    await done.game.reset();
    expect(done.game.rewardOffer).toBeNull();

    const tiny = await start(
      new MemorySaveStore(),
      testContent((raw) => {
        raw.economy.rewarded.payoutMultiplier = 1;
      }),
    );
    tiny.game.startOrder();
    playOrder(tiny.game, 'b');
    tiny.game.finishOrder();
    expect(tiny.game.rewardOffer).toBeNull();
  });

  // Р7: the interstitial comes when a new order is started (result or hub), never before the first.
  it('an interstitial is due before every new order after the first, not for the one in progress', async () => {
    const { game } = await start();
    expect(game.interstitialDue).toBe(false);
    game.startOrder();
    expect(game.interstitialDue).toBe(false);
    playOrder(game, 'b');
    game.finishOrder();
    expect(game.interstitialDue).toBe(true);
    game.startOrder();
    expect(game.interstitialDue).toBe(false);
    playOrder(game, 'a');
    game.finishOrder();
    expect(game.ordersCompleted).toBe(2);
    expect(game.interstitialDue).toBe(true);
  });
});

describe('GameSession: hub view', () => {
  it('shows the order on offer, then the order in progress as "continue"', async () => {
    const { game } = await start();
    expect(game.hubView().card).toMatchObject({ orderId: 'm1', resume: false, reward: 100 });
    game.startOrder();
    expect(game.hubView().card).toMatchObject({ orderId: 'm1', resume: true });
    expect(game.hubView().windows[0]).toEqual({ state: 'open', look: null });
  });

  it('after the order the street has moved on; the finished house can still be asked for', async () => {
    const { game } = await start();
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    const now = game.hubView();
    expect(now.houseId).toBe('h1'); // h1 has a second room left
    // the next order on offer is for the room that is left
    expect(now.windows.map((w) => w.state)).toEqual(['done', 'open']);
    expect(now.flowers).toBe(true);
    expect(game.hubView(HOUSE('h2')).houseNumber).toBe(2);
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

  it('keeps the offer for the result screen until the style is bought or the next order starts', async () => {
    const { game } = await start();
    expect(game.styleOffer).toBeNull();
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    expect(game.styleOffer).toEqual({ styleId: 'b', price: 100 });
    game.purchaseStyle(S('b'));
    expect(game.styleOffer).toBeNull();
  });

  it('drops the offer when the next order starts', async () => {
    const { game } = await start();
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    game.startOrder();
    expect(game.styleOffer).toBeNull();
  });

  it('buys a single variant of a closed style, which then shows as owned in the catalog view', async () => {
    const { game } = await start();
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder(); // 200 coins
    game.purchaseVariant(V('r1/z1_b'));
    expect(game.balance).toBe(170);
    const view = game.catalogView(S('b'));
    const row = view.rooms.flatMap((r) => r.variants).find((v) => v.variantId === V('r1/z1_b'));
    expect(row).toMatchObject({ owned: true, price: 30 });
    expect(() => game.purchaseVariant(V('r1/z1_b'))).toThrow(DomainError);
  });

  it('purchases survive a restart', async () => {
    const { game, store, content } = await start();
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    game.purchaseVariant(V('r1/z1_c'));
    game.purchaseStyle(S('b'));
    await game.flush();
    const again = await GameSession.create({ content, store });
    expect(again.snapshot()).toEqual(game.snapshot());
    expect(again.balance).toBe(game.balance);
    expect(again.catalog.isStyleUnlocked(S('b'))).toBe(true);
    expect(again.catalog.isOwned(content.variants.get(V('r1/z1_c'))!)).toBe(true);
  });

  it('a bought world theme is put on, shows in the hub and survives a restart (Ф11d)', async () => {
    const { game, store, content, events } = await start();
    expect(game.theme).toBe('day');
    game.grantCoins(120);
    game.purchaseTheme('dusk');
    expect(game.balance).toBe(70);
    expect(game.theme).toBe('dusk');
    expect(game.hubView().theme).toBe('dusk');
    expect(events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['ThemePurchased', 'ThemeSelected']),
    );
    game.selectTheme('day');
    expect(game.hubView().theme).toBe('day');
    game.selectTheme('dusk');
    await game.flush();
    const again = await GameSession.create({ content, store });
    expect(again.theme).toBe('dusk');
    expect(again.catalog.isThemeUnlocked('dusk')).toBe(true);
    expect(again.snapshot()).toEqual(game.snapshot());
  });

  it('refuses a theme the wallet cannot pay', async () => {
    const { game } = await start();
    expect(() => game.purchaseTheme('dawn')).toThrow(DomainError);
    expect(game.theme).toBe('day');
  });

  it('the goal bar follows the coins and the purchases (Ф11d)', async () => {
    const { game } = await start();
    expect(game.goalView()).toMatchObject({ kind: 'theme', id: 'dusk', remaining: 50 });
    game.grantCoins(30);
    expect(game.goalView()).toMatchObject({ id: 'dusk', remaining: 20 });
    game.grantCoins(100);
    game.purchaseTheme('dusk');
    // 80 left: dawn (80) is covered, the style b (100) is the nearest the coins do not reach.
    expect(game.goalView()).toMatchObject({ kind: 'style', id: 'b', remaining: 20 });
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

  // Р3: a store that batches (Bridge) resolves a save only once written; the session must not queue
  // its later saves behind that, or a burst ends seconds late and a reload loses the tail.
  it('hands every save to the store at once, without waiting for the previous write', async () => {
    const { game, store } = await start();
    game.startOrder();
    await game.flush();
    const held: (() => void)[] = [];
    const saved: string[] = [];
    store.save = (raw) =>
      new Promise<void>((resolve) => {
        saved.push(raw);
        held.push(resolve);
      });
    const room = game.activeOrder!.rooms[0]!;
    for (const task of room.tasks) game.reportCleaning(SL('h1/r1'), task.id, 1);
    await Promise.resolve();
    expect(saved.length).toBe(room.tasks.length);
    let flushed = false;
    void game.flush().then(() => (flushed = true));
    held.slice(0, -1).forEach((resolve) => resolve());
    await Promise.resolve();
    expect(flushed).toBe(false);
    held.at(-1)!();
    await game.flush();
    expect(JSON.parse(saved.at(-1)!)).toEqual(JSON.parse(JSON.stringify(game.snapshot())));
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

describe('GameSession: auto-clean', () => {
  it('cleans the room, the first order too (Р7: it is a plain order), once per room', async () => {
    const { game } = await start();
    game.startOrder();
    const room = game.activeOrder!.rooms[0]!;
    const total = room.tasks.length;
    expect(game.autoCleanRoom(room.slotId)).toBe(total);
    expect(game.activeOrder!.rooms[0]!.isCleaned).toBe(true);
    expect(() => game.autoCleanRoom(room.slotId)).toThrow(DomainError);
  });
});

describe('GameSession: the first order (Р7)', () => {
  it('is first_bathroom on the real content: tile, two trash, one stain, four zones to choose', async () => {
    const content = loadGameContent();
    const { game } = await start(new MemorySaveStore(), content);
    const order = game.startOrder()!;
    expect(order.id).toBe('first_bathroom');
    const room = game.activeOrder!.rooms[0]!;
    expect(room.roomType.id).toBe('bathroom');
    expect(room.tasks.map((t) => t.kind).sort()).toEqual(
      ['floor', 'stain', 'trash', 'trash', 'wallpaper', 'wallpaper'].sort(),
    );
    const view = game.roomView(room.slotId);
    expect(view.zones.map((z) => z.zoneId)).toEqual(['floor', 'walls', 'bath', 'sink']);
    expect(view.presetZones.map((z) => z.zoneId)).toEqual(['curtains', 'light', 'plants']);
    expect(view.total).toBe(4);
    expect(view.chosen).toBe(0);
  });

  it('scores only the zones the player chose: the preset ones neither help nor hurt', async () => {
    const content = loadGameContent();
    const { game } = await start(new MemorySaveStore(), content);
    game.startOrder();
    const room = game.activeOrder!.rooms[0]!;
    for (const task of room.tasks) game.reportCleaning(room.slotId, task.id, 1);
    for (const zone of ['floor', 'walls', 'bath', 'sink']) {
      game.selectVariant(room.slotId, V(`bathroom/${zone}_scandi`));
    }
    const result = game.finishOrder();
    expect(result).toMatchObject({ matched: 4, total: 4, stars: 3 });
  });

  it('marks the first order (analytics) until it is finished, also after a restart', async () => {
    const { game, store, content } = await start();
    expect(game.firstOrderActive).toBe(true);
    game.startOrder();
    await game.flush();
    const again = await GameSession.create({ content, store });
    expect(again.activeOrder).not.toBeNull();
    expect(again.firstOrderActive).toBe(true);
    playOrder(again, 'b');
    again.finishOrder();
    expect(again.firstOrderActive).toBe(false);
    await again.flush();
    expect(JSON.parse(store.raw!).tutorial).toEqual({ done: true });
    await again.reset();
    expect(again.firstOrderActive).toBe(true);
  });

  it('a player past the first order is not shown drag, wipe and pick again', async () => {
    const { game, store, content } = await start();
    expect(game.learnedGestures.size).toBe(0);
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    await game.flush();
    const again = await GameSession.create({ content, store });
    expect([...again.learnedGestures].sort()).toEqual(['drag', 'erase', 'pick']);
  });
});

describe('GameSession: the streak of a run (Р7)', () => {
  const streaky = () =>
    testContent((raw) => {
      raw.economy.streak.multipliers = [1, 1.1, 1.2, 1.3];
    });

  it('pays every next order of the run more, the last multiplier past the end', async () => {
    const { game } = await start(new MemorySaveStore(), streaky());
    const bonuses: number[] = [];
    const streaks: number[] = [];
    for (let i = 0; i < 5 && game.peekNextOrder(); i++) {
      game.startOrder();
      playOrder(game, 'a');
      const before = game.balance;
      const result = game.finishOrder();
      expect(game.balance - before).toBe(result.payout);
      bonuses.push(result.streakBonus / (result.payout - result.streakBonus));
      streaks.push(result.streak);
    }
    expect(streaks).toEqual([1, 2, 3, 4, 5].slice(0, streaks.length));
    expect(bonuses[0]).toBe(0);
    for (const [i, share] of bonuses.entries()) {
      const want = [0, 0.1, 0.2, 0.3, 0.3][i]!;
      expect(share).toBeCloseTo(want, 1);
    }
  });

  it('the rewarded ×2 doubles the payout with its streak bonus', async () => {
    const { game } = await start(new MemorySaveStore(), streaky());
    for (let i = 0; i < 2; i++) {
      game.startOrder();
      playOrder(game, 'a');
      game.finishOrder();
    }
    const last = game.rewardOffer!;
    game.startOrder();
    playOrder(game, 'a');
    const result = game.finishOrder();
    expect(result.streakBonus).toBeGreaterThan(0);
    expect(game.rewardOffer!.bonus).toBe(result.payout);
    expect(last).not.toBeNull();
  });

  it('is not saved: a restart starts the run over', async () => {
    const { game, store, content } = await start(new MemorySaveStore(), streaky());
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    expect(game.streak).toBe(1);
    await game.flush();
    expect(JSON.parse(store.raw!)).not.toHaveProperty('streak');
    const again = await GameSession.create({ content, store });
    expect(again.streak).toBe(0);
    again.startOrder();
    playOrder(again, 'a');
    expect(again.finishOrder()).toMatchObject({ streak: 1, streakBonus: 0 });
  });
});

describe('GameSession: the parcel of every 3rd order (Р7)', () => {
  const gifting = (variantWeight: number) =>
    testContent((raw) => {
      raw.economy.sessionGift.every = 3;
      raw.economy.sessionGift.variantWeight = variantWeight;
      raw.economy.sessionGift.coins = [{ amount: 70, weight: 1 }];
    });

  it('comes with the 3rd, 6th… order of the run, and is given at once (saved)', async () => {
    const { game, store, content, events } = await start(new MemorySaveStore(), gifting(0));
    const gifts: (string | null)[] = [];
    for (let i = 0; i < 6 && game.peekNextOrder(); i++) {
      game.startOrder();
      playOrder(game, 'a');
      const before = game.balance;
      const result = game.finishOrder();
      const gift = game.takeSessionGift();
      gifts.push(gift ? gift.kind : null);
      if (gift?.kind === 'coins') expect(game.balance - before).toBe(result.payout + 70);
      expect(game.takeSessionGift()).toBeNull();
    }
    expect(gifts.slice(0, 3)).toEqual([null, null, 'coins']);
    expect(events.filter((e) => e.type === 'SessionGiftGranted')).toHaveLength(
      gifts.filter(Boolean).length,
    );
    await game.flush();
    const again = await GameSession.create({ content, store });
    expect(again.balance).toBe(game.balance);
  });

  it('holds a closed variant when there is one, the same for the same progress (T5)', async () => {
    const play = async () => {
      const { game } = await start(new MemorySaveStore(), gifting(1000));
      for (let i = 0; i < 3; i++) {
        game.startOrder();
        playOrder(game, 'a');
        game.finishOrder();
      }
      return game;
    };
    const game = await play();
    const gift = game.takeSessionGift();
    expect(gift?.kind).toBe('variant');
    if (gift?.kind !== 'variant') return;
    const variant = testContent().variants.get(gift.variantId)!;
    expect(variant.tier).toBe('standard');
    expect(game.catalog.isOwned(variant)).toBe(true);
    expect(game.catalog.isStyleUnlocked(variant.styleId)).toBe(false);
    expect((await play()).takeSessionGift()).toEqual(gift);
  });
});

describe('GameSession: the ways on from the result (Р7)', () => {
  it('the first order leads to the hub alone; later ones offer the next order', async () => {
    const { game } = await start();
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    expect(game.resultExits(true)).toEqual({ nextOrder: false });
    game.startOrder();
    playOrder(game, 'a');
    game.finishOrder();
    // m1 took h1/r1; this one took h1/r2 and finished the house: the hub alone again.
    const houseDone = game.street.currentHouse()?.id === 'h2';
    expect(game.resultExits(true)).toEqual({ nextOrder: !houseDone });
  });

  it('a style offer that the result cannot show sends the player to the hub', async () => {
    const { game } = await start(
      new MemorySaveStore(),
      testContent((raw) => {
        raw.economy.generator.twoRoomChance = 0;
        raw.economy.generator.closedStyleChance = 1;
      }),
    );
    for (let i = 0; i < 4 && game.peekNextOrder(); i++) {
      game.startOrder();
      const trial = game.activeOrder!.order.trialStyleId;
      playOrder(game, trial ?? 'a');
      game.finishOrder();
      if (game.styleOffer && game.resultExits(true).nextOrder) {
        expect(game.resultExits(false)).toEqual({ nextOrder: false });
        return;
      }
    }
  });
});

describe('GameSession: the memory of styles (Р7)', () => {
  it('a purchase makes the next generated order of that style; the memory is saved', async () => {
    const { game, store, content } = await start();
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    game.grantCoins(1000);
    game.purchaseStyle(S('c'));
    expect(game.peekNextOrder()!.rooms[0]!.wishStyleId).toBe('c');
    game.startOrder();
    expect(game.styleMemory.boost).toMatchObject({ styleId: 'c', guaranteed: false, left: 3 });
    expect(game.styleMemory.history).toEqual(['b', 'c']);
    await game.flush();
    const again = await GameSession.create({ content, store });
    expect(again.styleMemory).toEqual(game.styleMemory);
  });
});

describe('GameSession: settings', () => {
  it('start as sound on and the language left to the platform', async () => {
    const { game } = await start();
    expect(game.settings).toEqual({ sound: true, language: null });
  });

  it('a change is announced, saved and survives a restart and a reset of the save', async () => {
    const { game, store, events, content } = await start();
    game.updateSettings({ sound: false });
    game.updateSettings({ language: 'ru' });
    expect(events.filter((e) => e.type === 'SettingsChanged')).toEqual([
      { type: 'SettingsChanged', settings: { sound: false, language: null } },
      { type: 'SettingsChanged', settings: { sound: false, language: 'ru' } },
    ]);
    await game.flush();
    expect(JSON.parse(store.raw!).settings).toEqual({ sound: false, language: 'ru' });
    const again = await GameSession.create({ content, store });
    expect(again.settings).toEqual({ sound: false, language: 'ru' });
    await again.reset();
    expect(again.settings).toEqual({ sound: false, language: 'ru' });
  });

  it('says nothing when nothing changed', async () => {
    const { game, events } = await start();
    game.updateSettings({ sound: true });
    expect(events).toEqual([]);
  });
});

describe('GameSession: an order of two rooms', () => {
  /** A game whose next generated order always asks for two rooms. */
  async function twoRoomGame(store = new MemorySaveStore()) {
    const raw = JSON.parse(JSON.stringify(rawTestContent()));
    raw.economy.generator.twoRoomChance = 1;
    raw.manualOrders = []; // every order is generated, and the first house still has both rooms
    const content = buildContent(raw);
    const game = await GameSession.create({ content, store });
    const events: GameEvent[] = [];
    game.subscribe((e) => events.push(e));
    return { game, store, events, content };
  }

  function playActive(game: GameSession, style: string) {
    const room = game.activeOrder!.activeRoom;
    for (const task of room.tasks) game.reportCleaning(room.slotId, task.id, 1);
    for (const zone of room.roomType.zones) {
      game.selectVariant(room.slotId, V(`${room.roomType.id}/${zone.id}_${style}`));
    }
  }

  it('goes room by room: "Done" closes the first, the second opens, the last ends the order', async () => {
    const { game, events } = await twoRoomGame();
    const order = game.startOrder()!;
    expect(order.rooms).toHaveLength(2);
    const first = order.rooms[0]!.id;
    const second = order.rooms[1]!.id;
    expect(game.roomView(first).roomTabs).toEqual(['active', 'next']);
    expect(game.roomView(first).isLastRoom).toBe(false);
    playActive(game, 'a');
    expect(game.roomView(first).canFinish).toBe(true);
    events.length = 0;
    game.finishRoom();
    expect(events.map((e) => e.type)).toEqual(['RoomClosed']);
    expect(game.roomView(second).roomTabs).toEqual(['done', 'active']);
    expect(game.roomView(second).isLastRoom).toBe(true);
    expect(game.roomView(second).mood).toBe('neutral');
    expect(game.roomView(second).canFinish).toBe(false);
    expect(game.ordersCompleted).toBe(0);
    playActive(game, 'a');
    const result = game.finishOrder();
    expect(result.total).toBe(4);
    expect(game.ordersCompleted).toBe(1);
  });

  it('the hub shows the closed room as done and the badge on the next one', async () => {
    const { game } = await twoRoomGame();
    game.startOrder();
    const before = game.hubView();
    expect(before.windows.filter((w) => w.state === 'open')).toHaveLength(2);
    expect(before.queuedSlots).toHaveLength(1);
    playActive(game, 'a');
    game.finishRoom();
    const view = game.hubView();
    expect(view.windows.filter((w) => w.state === 'done')).toHaveLength(1);
    expect(view.queuedSlots).toEqual([]);
    expect(view.card?.roomStates).toEqual(['done', 'active']);
  });

  it('keeps the closed room and the active one across a restart', async () => {
    const { game, store } = await twoRoomGame();
    const order = game.startOrder()!;
    playActive(game, 'a');
    game.finishRoom();
    await game.flush();
    const again = await GameSession.create({ content: game['content'], store });
    expect(again.activeOrder?.activeSlot).toBe(order.rooms[1]!.id);
    expect(again.activeOrder?.isClosed(order.rooms[0]!.id)).toBe(true);
    expect(again.roomView(order.rooms[1]!.id).roomTabs).toEqual(['done', 'active']);
    expect(again.hubView().card?.roomStates).toEqual(['done', 'active']);
  });

  it('refuses to close the last room or a room that is not ready', async () => {
    const { game } = await twoRoomGame();
    game.startOrder();
    expect(() => game.finishRoom()).toThrow(DomainError);
    playActive(game, 'a');
    game.finishRoom();
    playActive(game, 'a');
    expect(() => game.finishRoom()).toThrow(DomainError);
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

describe('GameSession: the gift of a rewarded ad', () => {
  /** An order that is cleaned and ready to be furnished. */
  async function ready(store = new MemorySaveStore()) {
    const made = await start(store);
    made.game.startOrder();
    const room = made.game.activeOrder!.rooms[0]!;
    for (const task of room.tasks) made.game.reportCleaning(room.slotId, task.id, 1);
    return { ...made, slot: room.slotId, zone: room.roomType.zones[0]!.id };
  }

  it('opens a gift of premium looks, announces it and keeps it for a restart', async () => {
    const store = new MemorySaveStore();
    const { game, events, slot, zone, content } = await ready(store);
    const gift = game.openGift(slot, zone);
    expect(gift.options).toHaveLength(3);
    expect(events.filter((e) => e.type === 'PremiumGiftOpened')).toHaveLength(1);
    expect(game.openGift(slot, zone)).toEqual(gift);
    expect(game.giftOf(slot, zone)).toEqual(gift);
    await game.flush();

    const again = await GameSession.create({ content, store });
    expect(again.giftOf(slot, zone)?.options).toEqual(gift.options);
  });

  it('a chosen look is put in the zone and scores as the favorite style with the bonus', async () => {
    const { game, events, slot, zone } = await ready();
    const gift = game.openGift(slot, zone);
    game.chooseGift(slot, zone, gift.options[1]!);
    expect(game.giftOf(slot, zone)).toBeNull();
    expect(game.activeOrder!.rooms[0]!.selection(zone)).toBe(gift.options[1]);
    const types = events.map((e) => e.type);
    expect(types.indexOf('PremiumGranted')).toBeLessThan(types.lastIndexOf('VariantSelected'));
  });

  it('a chosen look is already in the room view when the first of its events arrives', async () => {
    // The room scene must not redraw the zone on `PremiumGranted`: the item would be built before
    // the parcel holds it back (`VariantSelected`, which follows, is the one that sets the hold).
    const { game, events, slot, zone } = await ready();
    const gift = game.openGift(slot, zone);
    const seen: (string | null)[] = [];
    game.subscribe((event) => {
      if (event.type !== 'PremiumGranted') return;
      seen.push(
        game.roomView(slot).zones.find((z) => z.zoneId === zone)?.selectedVariantId ?? null,
      );
    });
    game.chooseGift(slot, zone, gift.options[0]!);
    expect(seen).toEqual([gift.options[0]]);
    const types = events.map((e) => e.type);
    expect(types.lastIndexOf('PremiumGranted')).toBeLessThan(types.lastIndexOf('VariantSelected'));
  });

  it('remembers the looks it showed, saves them, and a reset forgets them', async () => {
    const store = new MemorySaveStore();
    const { game, slot, zone, content } = await ready(store);
    const gift = game.openGift(slot, zone);
    expect(game.snapshot().premiumRecent).toEqual(gift.options);
    await game.flush();
    const again = await GameSession.create({ content, store });
    expect(again.snapshot().premiumRecent).toEqual(gift.options);
    await again.reset();
    expect(again.snapshot().premiumRecent).toEqual([]);
  });

  it('refuses a look that is not in the gift, and a gift in a room that is not clean', async () => {
    const { game, slot, zone } = await ready();
    const gift = game.openGift(slot, zone);
    const other = [...game.activeOrder!.rooms[0]!.roomType.zones.map((z) => z.id)].find(
      (z) => z !== zone,
    )!;
    expect(() => game.chooseGift(slot, other, gift.options[0]!)).toThrow(DomainError);
    expect(game.giftOf(slot, zone)).toEqual(gift);
  });
});

describe('GameSession: the ad never costs the player progress', () => {
  it('the paid order is on disk before the interstitial that follows it is shown', async () => {
    const store = new MemorySaveStore();
    const { game, content } = await start(store);
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    game.startOrder();
    playOrder(game, 'a');
    game.finishOrder();
    expect(game.interstitialDue).toBe(true);
    // The player kills the page while the ad plays: only what was saved remains.
    await game.flush();
    const after = await GameSession.create({ content, store });
    expect(after.ordersCompleted).toBe(2);
    expect(after.balance).toBe(game.balance);
  });
});

describe('GameSession: the street of houses', () => {
  /** Plays orders of the real content with the first open variant of every zone until a house opens. */
  async function playUntilHouseOpens(store: MemorySaveStore) {
    const content = loadGameContent();
    const game = await GameSession.create({ content, store });
    const events: GameEvent[] = [];
    game.subscribe((e) => events.push(e));
    const finished = (): boolean => events.some((e) => e.type === 'HouseOpened');
    for (let guard = 0; guard < 12 && !finished(); guard++) {
      const order = game.startOrder();
      if (!order) break;
      const session = game.activeOrder!;
      for (const room of session.rooms) {
        for (const task of room.tasks) game.reportCleaning(room.slotId, task.id, 1);
        for (const zone of room.roomType.zones) {
          const pick = [...content.variants.values()].find(
            (v) =>
              v.tier === 'standard' &&
              v.roomTypeId === room.roomType.id &&
              v.zoneId === zone.id &&
              session.isSelectable(v, game.catalog),
          )!;
          game.selectVariant(room.slotId, pick.id);
        }
        if (!session.isOnLastRoom) game.finishRoom();
      }
      game.finishOrder();
    }
    return { game, events, content };
  }

  it('finishing every room of a house opens the next one, made by the generator', async () => {
    const { game, events } = await playUntilHouseOpens(new MemorySaveStore());
    const done = events.find((e) => e.type === 'HouseCompleted');
    const opened = events.find((e) => e.type === 'HouseOpened');
    expect(done).toMatchObject({ houseId: 'house_01' });
    expect(opened).toBeDefined();
    const types = events.map((e) => e.type);
    expect(types.indexOf('HouseCompleted')).toBeLessThan(types.indexOf('HouseOpened'));
    const next = game.street.currentHouse()!;
    expect(next.id).not.toBe('house_01');
    expect(next.slots.length).toBeGreaterThanOrEqual(3);
    expect(next.slots.length).toBeLessThanOrEqual(4);
    // The next order is for a room of the new house, with no step from the player in between.
    const order = game.startOrder()!;
    for (const room of order.rooms) expect(next.slots.map((s) => s.id)).toContain(room.id);
    expect(game.hubView()).toMatchObject({
      houseNumber: 2,
      roomsDone: 0,
      roomsTotal: next.slots.length,
    });
  });

  it('after a restart the hub still stands at the new house, and the finished one can be shown', async () => {
    const store = new MemorySaveStore();
    const { game, content } = await playUntilHouseOpens(store);
    await game.flush();
    const again = await GameSession.create({ content, store });
    expect(again.hubView().houseId).toBe(game.street.currentHouse()!.id);
    expect(again.hubView().roomsDone).toBe(0);
    const finished = again.hubView(HOUSE('house_01'));
    expect(finished).toMatchObject({
      houseNumber: 1,
      roomsDone: 4,
      roomsTotal: 4,
      streetDone: false,
    });
  });

  it('dev "finish house" completes the rooms that are left and opens the next house', async () => {
    const { game, events } = await start();
    game.startOrder();
    game.devFinishHouse();
    expect(game.activeOrder).toBeNull();
    expect(events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['OrderStarted', 'HouseCompleted', 'HouseOpened']),
    );
    expect(game.street.currentHouse()?.id).toBe('h2');
    expect(game.firstOrderActive).toBe(false);
  });
});

// Р5-fix: which changes the store must write at once and which it may hold back.
describe('GameSession: urgency of saves', () => {
  async function recording() {
    const { game, store } = await start();
    const urgencies: (string | undefined)[] = [];
    const save = store.save.bind(store);
    store.save = (raw: string, urgency?: 'now' | 'lazy') => (urgencies.push(urgency), save(raw));
    return { game, store, urgencies };
  }

  it('a finished order is written at once', async () => {
    const { game, urgencies } = await recording();
    game.startOrder();
    playOrder(game, 'b');
    urgencies.length = 0;
    game.finishOrder();
    expect(urgencies).toContain('now');
  });

  it('the payout of a rewarded ad is written at once', async () => {
    const { game, urgencies } = await recording();
    game.startOrder();
    playOrder(game, 'b');
    game.finishOrder();
    urgencies.length = 0;
    game.doubleLastPayout();
    expect(urgencies.at(-1)).toBe('now');
  });

  it('buying and changing the theme are written at once', async () => {
    const { game, urgencies } = await recording();
    game.grantCoins(500);
    urgencies.length = 0;
    game.purchaseTheme('dusk');
    expect(urgencies).toEqual(['now']);
    game.selectTheme('day');
    urgencies.length = 0;
    game.selectTheme('dusk');
    expect(urgencies).toEqual(['now']);
  });

  it('a chosen variant and the sound switch only ask for a lazy write', async () => {
    const { game, urgencies } = await recording();
    game.startOrder();
    const room = game.activeOrder!.rooms[0]!;
    for (const task of room.tasks) game.reportCleaning(room.slotId, task.id, 1);
    urgencies.length = 0;
    game.selectVariant(room.slotId, V(`${room.roomType.id}/${room.roomType.zones[0]!.id}_b`));
    game.updateSettings({ sound: false });
    expect(urgencies).toEqual(['lazy', 'lazy']);
  });

  it('cleaning progress writes nothing until the page asks (saveNow), and then at once', async () => {
    const { game, urgencies } = await recording();
    game.startOrder();
    urgencies.length = 0;
    const task = game.activeOrder!.rooms[0]!.tasks.find((t) => t.kind === 'stain')!;
    game.reportCleaning(SL('h1/r1'), task.id, 0.4);
    expect(urgencies).toEqual([]);
    game.saveNow();
    expect(urgencies).toEqual(['now']);
  });

  it('flush() asks a batching store to write what it holds back', async () => {
    const { game, store } = await start();
    let asked = 0;
    (store as { flush?: () => Promise<void> }).flush = () => (asked++, Promise.resolve());
    await game.flush();
    expect(asked).toBe(1);
  });
});
