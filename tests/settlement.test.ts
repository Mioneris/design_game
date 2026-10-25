import { describe, expect, it } from 'vitest';
import { Catalog } from '../src/domain/catalog';
import { drainEvents } from '../src/domain/events';
import { orderId, roomTypeId } from '../src/domain/ids';
import type { Order } from '../src/domain/order';
import { OrderSession } from '../src/domain/order-session';
import { settleOrder } from '../src/domain/settlement';
import { Street } from '../src/domain/street';
import { Wallet } from '../src/domain/wallet';
import { C, S, SL, testContent, V } from './helpers/content';

const content = testContent();

function play(patch: Partial<Order>, style: string) {
  const order: Order = {
    id: orderId('o1'),
    clientId: C('bob'),
    guestSeed: null,
    rooms: [{ id: SL('h1/r1'), roomTypeId: roomTypeId('r1') }],
    wishStyleId: S('b'),
    basePayout: 100,
    trialStyleId: null,
    seed: 5,
    ...patch,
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
