import { describe, expect, it } from 'vitest';
import { Catalog } from '../src/domain/catalog';
import type { GameContent, RoomSlot } from '../src/domain/content';
import { DomainError } from '../src/domain/errors';
import { orderId, roomTypeId, type StyleId } from '../src/domain/ids';
import type { Order } from '../src/domain/order';
import { OrderSession } from '../src/domain/order-session';
import { buildContent } from '../src/application/content';
import { C, S, SL, Z, premiumId, rawTestContent, testContent, V } from './helpers/content';

const PREM = premiumId('r1', 'z1', 'a');

const content: GameContent = testContent();

/** A test order; `wishStyleId` is the style of every room that does not name its own (Р7). */
type OrderPatch = Omit<Partial<Order>, 'rooms'> & {
  readonly rooms?: readonly (RoomSlot & { readonly wishStyleId?: StyleId })[];
  readonly wishStyleId?: StyleId;
};

function order(patch: OrderPatch = {}): Order {
  const { wishStyleId = S('a'), rooms, ...rest } = patch;
  return {
    id: orderId('o1'),
    clientId: C('ann'),
    guestSeed: null,
    basePayout: 100,
    trialStyleId: null,
    seed: 77,
    ...rest,
    rooms: (rooms ?? [{ id: SL('h1/r1'), roomTypeId: roomTypeId('r1') }]).map((r) => ({
      ...r,
      wishStyleId: r.wishStyleId ?? wishStyleId,
    })),
  };
}

function cleaned(session: OrderSession): OrderSession {
  for (const room of session.rooms) {
    for (const task of room.tasks) session.reportCleaning(room.slotId, task.id, 1);
  }
  session.pullEvents();
  return session;
}

/** Picks style `style` in every zone of every room. */
function furnish(
  session: OrderSession,
  catalog: Catalog,
  style: StyleId | ((zone: string) => StyleId),
) {
  for (const room of session.rooms) {
    for (const zone of room.roomType.zones) {
      const s = typeof style === 'function' ? style(zone.id) : style;
      session.selectVariant(room.slotId, V(`${room.roomType.id}/${zone.id}_${s}`), catalog);
    }
  }
}

const catalog = () => Catalog.initial(content);

const TWO_ROOMS = [
  { id: SL('h1/r1'), roomTypeId: roomTypeId('r1') },
  { id: SL('h1/r2'), roomTypeId: roomTypeId('r2') },
];

/** Cleans and furnishes the active room only, the way the player does it. */
function playActiveRoom(session: OrderSession, style: StyleId | ((zone: string) => StyleId)) {
  const room = session.activeRoom;
  for (const task of room.tasks) session.reportCleaning(room.slotId, task.id, 1);
  for (const zone of room.roomType.zones) {
    const s = typeof style === 'function' ? style(zone.id) : style;
    session.selectVariant(room.slotId, V(`${room.roomType.id}/${zone.id}_${s}`), catalog());
  }
}
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return error instanceof DomainError ? error.code : 'other';
  }
  return 'none';
};

describe('OrderSession: cleaning', () => {
  it('starts with a seeded dirt layout and announces itself', () => {
    const a = OrderSession.start(order(), content);
    const b = OrderSession.start(order(), content);
    expect(a.rooms[0]!.toSnapshot()).toEqual(b.rooms[0]!.toSnapshot());
    expect(a.rooms[0]!.tasks.filter((t) => t.kind === 'trash' || t.kind === 'stain')).toHaveLength(
      3,
    );
    expect(a.rooms[0]!.tasks.filter((t) => t.kind === 'furniture')).toHaveLength(2);
    expect(a.rooms[0]!.tasks.filter((t) => t.kind === 'wallpaper').length).toBeGreaterThanOrEqual(
      1,
    );
    expect(a.pullEvents()).toEqual([
      {
        type: 'OrderStarted',
        orderId: 'o1',
        slotIds: ['h1/r1'],
        wishStyleIds: ['a'],
        trialStyleId: null,
      },
    ]);
  });

  it('emits progress, task and room events, RoomCleaned once', () => {
    const session = OrderSession.start(order(), content);
    session.pullEvents();
    const [first, ...rest] = session.rooms[0]!.tasks;
    const last = rest.pop()!;
    session.reportCleaning(SL('h1/r1'), first!.id, 0.5);
    session.reportCleaning(SL('h1/r1'), first!.id, 1);
    for (const task of rest) session.reportCleaning(SL('h1/r1'), task.id, 1);
    expect(session.isCleaned).toBe(false);
    session.reportCleaning(SL('h1/r1'), last.id, 1);
    const types = session.pullEvents().map((e) => e.type);
    expect(types.filter((t) => t === 'RoomCleaned')).toHaveLength(1);
    expect(types.filter((t) => t === 'CleaningTaskCompleted')).toHaveLength(
      session.rooms[0]!.tasks.length,
    );
    expect(types.at(-1)).toBe('RoomCleaned');
    expect(session.isCleaned).toBe(true);
  });

  it('auto-clean closes every open task, ends in RoomCleaned once and is paid once per room', () => {
    const session = OrderSession.start(order(), content);
    const slot = SL('h1/r1');
    const [first] = session.rooms[0]!.tasks;
    session.reportCleaning(slot, first!.id, 1);
    session.pullEvents();
    const total = session.rooms[0]!.tasks.length;
    expect(session.autoClean(slot)).toBe(total - 1);
    const types = session.pullEvents().map((e) => e.type);
    expect(types.filter((t) => t === 'CleaningTaskCompleted')).toHaveLength(total - 1);
    expect(types.filter((t) => t === 'RoomCleaned')).toHaveLength(1);
    expect(types.at(-1)).toBe('RoomCleaned');
    expect(session.isCleaned).toBe(true);
    // Nothing left: a second ad in the same room is refused.
    expect(code(() => session.autoClean(slot))).toBe('REWARD_UNAVAILABLE');
  });

  it('auto-clean needs an open room and a known slot', () => {
    const session = OrderSession.start(order(), content);
    expect(code(() => session.autoClean(SL('zzz')))).toBe('UNKNOWN_REF');
  });

  it('rejects unknown tasks and slots', () => {
    const session = OrderSession.start(order(), content);
    expect(code(() => session.reportCleaning(SL('h1/r1'), 'nope', 1))).toBe('UNKNOWN_REF');
    expect(code(() => session.reportCleaning(SL('zzz'), 'trash_1', 1))).toBe('UNKNOWN_REF');
  });
});

describe('OrderSession: free choice', () => {
  it('forbids choosing in a dirty room', () => {
    const session = OrderSession.start(order(), content);
    expect(code(() => session.selectVariant(SL('h1/r1'), V('r1/z1_a'), catalog()))).toBe(
      'ROOM_NOT_CLEANED',
    );
  });

  it('lets the player change a zone repeatedly and reports the previous pick', () => {
    const session = cleaned(OrderSession.start(order(), content));
    const cat = catalog();
    session.selectVariant(SL('h1/r1'), V('r1/z1_a'), cat);
    session.selectVariant(SL('h1/r1'), V('r1/z1_a'), cat); // same variant: nothing happens
    session.grantPremium(PREM);
    session.selectVariant(SL('h1/r1'), PREM, cat);
    session.selectVariant(SL('h1/r1'), V('r1/z1_a'), cat);
    const picks = session.pullEvents().filter((e) => e.type === 'VariantSelected');
    expect(picks.map((e) => [e.variantId, e.previousVariantId])).toEqual([
      ['r1/z1_a', null],
      [PREM, 'r1/z1_a'],
      ['r1/z1_a', PREM],
    ]);
  });

  it('tells the client reaction: favorite is happy, "also likes" doubtful, the rest unhappy', () => {
    const session = cleaned(OrderSession.start(order(), content));
    const cat = catalog();
    session.selectVariant(SL('h1/r1'), V('r1/z1_a'), cat);
    const [pick] = session.pullEvents();
    expect(pick).toMatchObject({ fit: 'primary', emotion: 'happy' });

    const other = cleaned(OrderSession.start(order({ trialStyleId: S('b') }), content));
    other.selectVariant(SL('h1/r1'), V('r1/z1_b'), cat);
    expect(other.pullEvents()[0]).toMatchObject({ fit: 'other', emotion: 'unhappy' });

    // ann (favorite a) also likes c.
    const second = cleaned(OrderSession.start(order({ trialStyleId: S('c') }), content));
    second.selectVariant(SL('h1/r1'), V('r1/z1_c'), cat);
    expect(second.pullEvents()[0]).toMatchObject({ fit: 'secondary', emotion: 'doubtful' });
  });

  it('moodOf: neutral at first, then from the current choices (a changed pick changes it)', () => {
    const session = cleaned(OrderSession.start(order({ trialStyleId: S('b') }), content));
    const cat = catalog();
    const slot = SL('h1/r1');
    expect(session.moodOf(slot)).toBe('neutral');
    session.selectVariant(slot, V('r1/z1_a'), cat);
    expect(session.moodOf(slot)).toBe('happy');
    session.selectVariant(slot, V('r1/z2_b'), cat);
    expect(session.moodOf(slot)).toBe('doubtful');
    session.selectVariant(slot, V('r1/z2_a'), cat);
    expect(session.moodOf(slot)).toBe('happy');
  });

  it('locks closed styles unless this order carries the trial for that style', () => {
    const cat = catalog();
    const plain = cleaned(OrderSession.start(order(), content));
    expect(code(() => plain.selectVariant(SL('h1/r1'), V('r1/z1_b'), cat))).toBe('VARIANT_LOCKED');

    const trial = cleaned(OrderSession.start(order({ trialStyleId: S('b') }), content));
    trial.selectVariant(SL('h1/r1'), V('r1/z1_b'), cat);
    expect(code(() => trial.selectVariant(SL('h1/r1'), V('r1/z2_c'), cat))).toBe('VARIANT_LOCKED');
  });

  it('premium variants need a grant, and only premium variants can be granted', () => {
    const session = cleaned(OrderSession.start(order(), content));
    const cat = catalog();
    expect(code(() => session.selectVariant(SL('h1/r1'), PREM, cat))).toBe('VARIANT_LOCKED');
    expect(code(() => session.grantPremium(V('r1/z1_a')))).toBe('VARIANT_MISPLACED');
    session.grantPremium(PREM);
    session.grantPremium(PREM);
    expect(session.pullEvents().filter((e) => e.type === 'PremiumGranted')).toHaveLength(1);
    // A look of another style than the client's is not for this order.
    expect(code(() => session.grantPremium(premiumId('r1', 'z1', 'b')))).toBe('VARIANT_MISPLACED');
    session.selectVariant(SL('h1/r1'), PREM, cat);
  });

  it('rejects a variant from another room or zone', () => {
    const session = cleaned(OrderSession.start(order(), content));
    expect(code(() => session.selectVariant(SL('h1/r1'), V('r2/z1_a'), catalog()))).toBe(
      'VARIANT_MISPLACED',
    );
    expect(code(() => session.selectVariant(SL('h1/r1'), V('nope'), catalog()))).toBe(
      'UNKNOWN_REF',
    );
  });
});

describe('OrderSession: finish', () => {
  it('"Done" needs every zone chosen', () => {
    const session = cleaned(OrderSession.start(order(), content));
    const cat = catalog();
    expect(session.canFinish).toBe(false);
    session.selectVariant(SL('h1/r1'), V('r1/z1_a'), cat);
    session.selectVariant(SL('h1/r1'), V('r1/z2_a'), cat);
    expect(session.canFinish).toBe(false);
    expect(code(() => session.finish())).toBe('ORDER_NOT_READY');
    session.selectVariant(SL('h1/r1'), V('r1/z3_a'), cat);
    expect(session.canFinish).toBe(true);
  });

  it('scores only the final state, not the choices along the way', () => {
    const session = cleaned(OrderSession.start(order({ trialStyleId: S('b') }), content));
    const cat = catalog();
    furnish(session, cat, S('b'));
    furnish(session, cat, S('a'));
    expect(session.finish()).toMatchObject({ matched: 3, total: 3, stars: 3, payout: 200 });
  });

  it('pays something even when nothing matches', () => {
    const session = cleaned(OrderSession.start(order({ trialStyleId: S('b') }), content));
    furnish(session, catalog(), S('b'));
    expect(session.finish()).toMatchObject({ matched: 0, stars: 0, payout: 50 });
  });

  it('scores the second style at half a point per zone', () => {
    const session = cleaned(OrderSession.start(order({ trialStyleId: S('c') }), content));
    // z1, z2 favorite (2 points), z3 "also likes" (0.5 points) of 3 zones.
    furnish(session, catalog(), (zone) => (zone === 'z3' ? S('c') : S('a')));
    const result = session.finish();
    expect(result).toMatchObject({ matched: 2, partial: 1, total: 3, stars: 2 });
    expect(result.score).toBeCloseTo(2.5 / 3);
  });

  it('the second style alone cannot reach the top: half the points, 0.5 of the score', () => {
    const session = cleaned(OrderSession.start(order({ trialStyleId: S('c') }), content));
    furnish(session, catalog(), S('c'));
    expect(session.finish()).toMatchObject({ matched: 0, partial: 3, score: 0.5, stars: 1 });
  });

  it('takes the points from economy.json, not from the code', () => {
    const custom = testContent((raw) => void (raw.economy.scoring.secondary = 0.25));
    const session = OrderSession.start(order({ trialStyleId: S('c') }), custom);
    cleaned(session);
    furnish(session, Catalog.initial(custom), S('c'));
    expect(session.finish().score).toBe(0.25);
  });

  it('a premium look of the client style earns 1.25 per zone, whoever the client is', () => {
    for (const client of ['ann', 'bob', 'cat']) {
      const style = { ann: 'a', bob: 'b', cat: 'c' }[client]!;
      const session = cleaned(
        OrderSession.start(
          order({ clientId: C(client), wishStyleId: S({ ann: 'a', bob: 'b', cat: 'c' }[client]!) }),
          content,
        ),
      );
      for (const room of session.rooms) {
        for (const zone of room.roomType.zones) {
          const gift = session.openGift(room.slotId, zone.id, []);
          const look = content.variants.get(gift.options[0]!)!;
          expect(look.styleId, client).toBe(style);
          session.chooseGift(room.slotId, zone.id, look.id);
          session.selectVariant(room.slotId, look.id, catalog());
        }
      }
      expect(session.finish(), client).toMatchObject({
        matched: 3,
        partial: 0,
        score: 1.25,
        stars: 3,
      });
    }
  });

  it('opens a gift with the same looks for the same order, room and zone, and others elsewhere', () => {
    const session = cleaned(OrderSession.start(order(), content));
    const gift = session.openGift(SL('h1/r1'), Z('z1'), []);
    expect(session.openGift(SL('h1/r1'), Z('z1'), [premiumId('r1', 'z1', 'a')])).toBe(gift);
    expect(session.giftOf(SL('h1/r1'), Z('z1'))).toEqual(gift);
    const seen = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
        cleaned(OrderSession.start(order({ seed }), content))
          .openGift(SL('h1/r1'), Z('z1'), [])
          .options.join(),
      ),
    );
    expect(seen.size).toBeGreaterThan(1);
    expect(session.premiumGrantOf(roomTypeId('r1'), Z('z1'))).toBeNull();
    session.chooseGift(SL('h1/r1'), Z('z1'), gift.options[1]!);
    expect(session.premiumGrantOf(roomTypeId('r1'), Z('z1'))?.id).toBe(gift.options[1]);
  });

  it('a gift is chosen from once: the others vanish and a second gift in the zone is refused', () => {
    const session = cleaned(OrderSession.start(order(), content));
    const gift = session.openGift(SL('h1/r1'), Z('z1'), []);
    expect(code(() => session.chooseGift(SL('h1/r1'), Z('z1'), premiumId('r1', 'z1', 'b')))).toBe(
      'VARIANT_MISPLACED',
    );
    expect(code(() => session.chooseGift(SL('h1/r1'), Z('z2'), gift.options[0]!))).toBe(
      'REWARD_UNAVAILABLE',
    );
    session.chooseGift(SL('h1/r1'), Z('z1'), gift.options[0]!);
    expect(session.giftOf(SL('h1/r1'), Z('z1'))).toBeNull();
    expect(code(() => session.openGift(SL('h1/r1'), Z('z1'), []))).toBe('REWARD_UNAVAILABLE');
    expect(session.isSelectable(content.variants.get(gift.options[2]!)!, catalog())).toBe(false);
  });

  it('a gift waits through a snapshot and offers the same looks after it', () => {
    const session = cleaned(OrderSession.start(order(), content));
    const gift = session.openGift(SL('h1/r1'), Z('z1'), []);
    const restored = OrderSession.restore(session.toSnapshot(), content);
    expect(restored.giftOf(SL('h1/r1'), Z('z1'))).toEqual(gift);
  });

  it('counts zones across all rooms of a multi-room order', () => {
    const session = OrderSession.start(order({ rooms: TWO_ROOMS, trialStyleId: S('b') }), content);
    playActiveRoom(session, (zone) => (zone === 'z3' ? S('b') : S('a')));
    session.closeRoom();
    playActiveRoom(session, S('a'));
    // r1: z1, z2 match, z3 does not; r2: z1 matches -> 3 of 4.
    expect(session.finish()).toMatchObject({
      matched: 3,
      total: 4,
      score: 0.75,
      stars: 2,
      payout: 150,
    });
  });

  it('is final: no more choices, cleaning or second finish', () => {
    const session = cleaned(OrderSession.start(order(), content));
    furnish(session, catalog(), S('a'));
    session.finish();
    expect(session.isFinished).toBe(true);
    expect(code(() => session.finish())).toBe('ORDER_FINISHED');
    expect(code(() => session.selectVariant(SL('h1/r1'), V('r1/z1_a'), catalog()))).toBe(
      'ORDER_FINISHED',
    );
    expect(code(() => session.reportCleaning(SL('h1/r1'), 'trash_1', 1))).toBe('ORDER_FINISHED');
  });
});

describe('OrderSession: snapshot', () => {
  it('round-trips cleaning, choices and premium grants', () => {
    const session = OrderSession.start(order(), content);
    const [task] = session.rooms[0]!.tasks;
    session.reportCleaning(SL('h1/r1'), task!.id, 0.4);
    const done = cleaned(OrderSession.start(order(), content));
    done.selectVariant(SL('h1/r1'), V('r1/z1_a'), catalog());
    done.grantPremium(premiumId('r1', 'z2', 'a', 'pb', 'rose'));
    for (const original of [session, done]) {
      const restored = OrderSession.restore(
        JSON.parse(JSON.stringify(original.toSnapshot())),
        content,
      );
      expect(restored.toSnapshot()).toEqual(original.toSnapshot());
    }
  });

  it('refuses a snapshot that points at content that is gone', () => {
    const snapshot = JSON.parse(
      JSON.stringify(cleaned(OrderSession.start(order(), content)).toSnapshot()),
    );
    snapshot.rooms[0].selections = [['z1', 'r1/removed_variant']];
    expect(code(() => OrderSession.restore(snapshot, content))).toBe('UNKNOWN_REF');
    const orphan = JSON.parse(
      JSON.stringify(cleaned(OrderSession.start(order(), content)).toSnapshot()),
    );
    orphan.rooms[0].slotId = 'ghost';
    expect(code(() => OrderSession.restore(orphan, content))).toBe('UNKNOWN_REF');
  });
});

describe('OrderSession: two rooms, one after the other', () => {
  const start = () =>
    OrderSession.start(order({ rooms: TWO_ROOMS, basePayout: 250, trialStyleId: S('b') }), content);

  it('opens with the first room and keeps the second one locked', () => {
    const session = start();
    expect(session.activeSlot).toBe('h1/r1');
    expect(session.activeRoomIndex).toBe(0);
    expect(session.isClosed(SL('h1/r1'))).toBe(false);
    expect(session.isClosed(SL('h1/r2'))).toBe(false);
    expect(code(() => session.reportCleaning(SL('h1/r2'), 'trash_1', 1))).toBe('ROOM_LOCKED');
    expect(code(() => session.selectVariant(SL('h1/r2'), V('r2/z1_a'), catalog()))).toBe(
      'ROOM_LOCKED',
    );
  });

  it('"Done" of a room needs that room cleaned and furnished, not the whole order', () => {
    const session = start();
    expect(session.canFinishRoom(SL('h1/r1'))).toBe(false);
    expect(code(() => session.closeRoom())).toBe('ORDER_NOT_READY');
    playActiveRoom(session, S('a'));
    expect(session.canFinishRoom(SL('h1/r1'))).toBe(true);
    expect(session.canFinishRoom(SL('h1/r2'))).toBe(false);
    // The first room is not the last: "Done" there only closes the room, the order goes on.
    expect(session.canFinish).toBe(false);
    expect(code(() => session.finish())).toBe('ORDER_NOT_READY');
  });

  it('closes the room for good and opens the next one', () => {
    const session = start();
    playActiveRoom(session, S('a'));
    session.pullEvents();
    session.closeRoom();
    expect(session.pullEvents()).toEqual([
      { type: 'RoomClosed', slotId: 'h1/r1', nextSlotId: 'h1/r2', look: null },
    ]);
    expect(session.activeSlot).toBe('h1/r2');
    expect(session.isClosed(SL('h1/r1'))).toBe(true);
    expect(session.isClosed(SL('h1/r2'))).toBe(false);
    // No way back: the closed room takes no more choices or cleaning.
    expect(code(() => session.selectVariant(SL('h1/r1'), V('r1/z1_b'), catalog()))).toBe(
      'ROOM_LOCKED',
    );
    expect(code(() => session.reportCleaning(SL('h1/r1'), 'trash_1', 1))).toBe('ROOM_LOCKED');
    expect(session.canFinishRoom(SL('h1/r1'))).toBe(false);
  });

  it('can finish only from the last room, and "Done" there closes it and ends the order', () => {
    const session = start();
    playActiveRoom(session, S('a'));
    session.closeRoom();
    expect(session.canFinish).toBe(false);
    playActiveRoom(session, S('a'));
    expect(session.canFinish).toBe(true);
    expect(code(() => session.closeRoom())).toBe('ORDER_NOT_READY');
    session.pullEvents();
    session.finish();
    expect(session.pullEvents().map((e) => e.type)).toEqual(['RoomClosed', 'OrderFinished']);
    expect(session.isClosed(SL('h1/r2'))).toBe(true);
  });

  it('scores all zones of the order together: sum of points over every zone', () => {
    const session = start();
    playActiveRoom(session, (zone) => (zone === 'z3' ? S('b') : S('a')));
    session.closeRoom();
    playActiveRoom(session, S('a'));
    // The second room opens neutral: only the second room's choices count for the client's face.
    expect(session.moodOf(SL('h1/r2'))).toBe('happy');
    expect(session.finish()).toMatchObject({ total: 4, matched: 3, score: 0.75, stars: 2 });
  });

  it('pays the base of the order (the generator already put the two-room bonus in it)', () => {
    const session = start();
    playActiveRoom(session, S('a'));
    session.closeRoom();
    playActiveRoom(session, S('a'));
    expect(session.finish()).toMatchObject({ stars: 3, payout: 500 });
  });

  it('starts the second room with a neutral client', () => {
    const session = start();
    playActiveRoom(session, S('a'));
    session.closeRoom();
    expect(session.moodOf(SL('h1/r2'))).toBe('neutral');
  });

  it('shows the looks of the closed rooms only, while the order goes on', () => {
    // The test rooms have no curtains zone: make z2 the one the hub shows.
    const withCurtains = buildContent(
      JSON.parse(JSON.stringify(rawTestContent()).replaceAll('z2', 'curtains')),
    );
    const session = OrderSession.start(
      order({ rooms: TWO_ROOMS, trialStyleId: S('b') }),
      withCurtains,
    );
    expect(session.closedWindowLooks()).toEqual({});
    const room = session.activeRoom;
    for (const task of room.tasks) session.reportCleaning(room.slotId, task.id, 1);
    for (const zone of room.roomType.zones) {
      session.selectVariant(room.slotId, V(`r1/${zone.id}_a`), Catalog.initial(withCurtains));
    }
    expect(session.closedWindowLooks()).toEqual({});
    session.closeRoom();
    expect(session.closedWindowLooks()).toEqual({ 'h1/r1': 'a' });
    expect(session.windowLooks()).toEqual({ 'h1/r1': 'a' });
  });

  it('round-trips the active room through a snapshot', () => {
    const session = start();
    playActiveRoom(session, S('a'));
    session.closeRoom();
    const restored = OrderSession.restore(
      JSON.parse(JSON.stringify(session.toSnapshot())),
      content,
    );
    expect(restored.toSnapshot()).toEqual(session.toSnapshot());
    expect(restored.activeSlot).toBe('h1/r2');
    expect(restored.isClosed(SL('h1/r1'))).toBe(true);
    expect(code(() => restored.reportCleaning(SL('h1/r1'), 'trash_1', 1))).toBe('ROOM_LOCKED');
  });

  it('refuses a snapshot whose active room is outside the order', () => {
    for (const bad of [-1, 2, 0.5]) {
      const snapshot = JSON.parse(JSON.stringify(start().toSnapshot()));
      snapshot.activeRoomIndex = bad;
      expect(code(() => OrderSession.restore(snapshot, content))).toBe('UNKNOWN_REF');
    }
  });

  it('a one-room order is unchanged: "Done" finishes it', () => {
    const session = OrderSession.start(order(), content);
    expect(session.isOnLastRoom).toBe(true);
    playActiveRoom(session, S('a'));
    expect(session.canFinish).toBe(true);
    expect(code(() => session.closeRoom())).toBe('ORDER_NOT_READY');
    expect(session.finish().stars).toBe(3);
  });
});
