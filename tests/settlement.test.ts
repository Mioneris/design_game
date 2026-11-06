import { describe, expect, it } from 'vitest';
import { Catalog } from '../src/domain/catalog';
import { drainEvents } from '../src/domain/events';
import { orderId, roomTypeId, type StyleId } from '../src/domain/ids';
import type { Order } from '../src/domain/order';
import { OrderSession } from '../src/domain/order-session';
import { settleOrder } from '../src/domain/settlement';
import { Street } from '../src/domain/street';
import { Wallet } from '../src/domain/wallet';
import { buildContent } from '../src/application/content';
import { C, rawTestContent, S, SL, testContent, V, Z } from './helpers/content';

const content = testContent();

function play(patch: Partial<Order> & { readonly wishStyleId?: StyleId }, style: string) {
  const { wishStyleId = S('b'), ...rest } = patch;
  const order: Order = {
    id: orderId('o1'),
    clientId: C('bob'),
    guestSeed: null,
    rooms: [{ id: SL('h1/r1'), roomTypeId: roomTypeId('r1'), wishStyleId }],
    basePayout: 100,
    trialStyleId: null,
    seed: 5,
    ...rest,
  };
  const catalog = Catalog.initial(content);
  const wallet = new Wallet();
  const street = Street.initial(content);
  const session = OrderSession.start(order, content);
  for (const task of session.rooms[0]!.tasks) session.reportCleaning(SL('h1/r1'), task.id, 1);
  for (const zone of ['z1', 'z2', 'z3'])
    session.selectVariant(SL('h1/r1'), V(`r1/${zone}_${style}`), catalog);
  drainEvents(session);
  const result = settleOrder(session, wallet, catalog, street);
  return { result, wallet, catalog, street, events: drainEvents(session, wallet, catalog, street) };
}

describe('settleOrder: what a room shows from outside', () => {
  // The test rooms have no curtains zone: make z2 the one the hub shows.
  const withCurtains = buildContent(
    JSON.parse(JSON.stringify(rawTestContent()).replaceAll('z2', 'curtains')),
  );

  function finishWith(style: string | null) {
    const order: Order = {
      id: orderId('o1'),
      clientId: C('bob'),
      guestSeed: null,
      rooms: [{ id: SL('h1/r1'), roomTypeId: roomTypeId('r1'), wishStyleId: S('b') }],
      basePayout: 100,
      trialStyleId: S('b'),
      seed: 5,
    };
    const catalog = Catalog.initial(withCurtains);
    const street = Street.initial(withCurtains);
    const session = OrderSession.start(order, withCurtains);
    for (const task of session.rooms[0]!.tasks) session.reportCleaning(SL('h1/r1'), task.id, 1);
    session.selectVariant(SL('h1/r1'), V('r1/z1_b'), catalog);
    session.selectVariant(SL('h1/r1'), V('r1/z3_b'), catalog);
    if (style) session.selectVariant(SL('h1/r1'), V(`r1/curtains_${style}`), catalog);
    return { session, street, catalog };
  }

  it('records the palette of the chosen curtains as the look of the room', () => {
    const { session, street, catalog } = finishWith('a');
    expect(session.windowLooks()).toEqual({ 'h1/r1': 'a' });
    session.selectVariant(SL('h1/r1'), V('r1/curtains_b'), catalog); // changed its mind
    settleOrder(session, new Wallet(), catalog, street);
    expect(street.lookOf(SL('h1/r1'))).toBe('b');
  });

  it('a premium curtain shows as the premium look', () => {
    const { session, street, catalog } = finishWith(null);
    const [look] = session.openGift(SL('h1/r1'), Z('curtains'), []).options;
    session.chooseGift(SL('h1/r1'), Z('curtains'), look!);
    session.selectVariant(SL('h1/r1'), look!, catalog);
    settleOrder(session, new Wallet(), catalog, street);
    expect(street.lookOf(SL('h1/r1'))).toBe('premium');
  });

  it('a room whose curtains were never chosen has none', () => {
    expect(finishWith(null).session.windowLooks()).toEqual({});
  });
});

describe('settleOrder', () => {
  it('pays the client and ticks the street', () => {
    const { result, wallet, street } = play({ wishStyleId: S('a') }, 'a');
    expect(result.payout).toBe(200);
    expect(wallet.balance).toBe(200);
    expect(street.isSlotDone(SL('h1/r1'))).toBe(true);
  });

  it('trial: spent at the end of the order, then the style is offered for sale', () => {
    const { events, catalog } = play({ trialStyleId: S('b') }, 'b');
    expect(events.map((e) => e.type)).toEqual([
      'RoomClosed',
      'OrderFinished',
      'WalletCredited',
      'TrialConsumed',
      'StylePurchaseOffered',
      'RoomSlotCompleted',
    ]);
    expect(events.find((e) => e.type === 'StylePurchaseOffered')).toMatchObject({
      styleId: 'b',
      price: 100,
    });
    expect(catalog.isTrialAvailable(S('b'))).toBe(false);
    expect(catalog.isStyleUnlocked(S('b'))).toBe(false);
  });

  it('an order on an open style makes no offer', () => {
    const { events } = play({ wishStyleId: S('a') }, 'a');
    expect(events.map((e) => e.type)).not.toContain('StylePurchaseOffered');
    expect(events.map((e) => e.type)).not.toContain('TrialConsumed');
  });

  it('a bad result still earns coins', () => {
    const { result, wallet } = play({ trialStyleId: S('b'), wishStyleId: S('a') }, 'b');
    expect(result.stars).toBe(0);
    expect(wallet.balance).toBeGreaterThan(0);
  });
});
