import { describe, expect, it } from 'vitest';
import { Catalog } from '../src/domain/catalog';
import { clientOf } from '../src/domain/guest';
import { loadGameContent } from '../src/content';
import en from '../src/content/i18n/en.json';
import ru from '../src/content/i18n/ru.json';
import { wishKeyOf } from '../src/domain/order';
import { issueOrder } from '../src/domain/order-issuer';
import { Street } from '../src/domain/street';
import { S, SL, testContent } from './helpers/content';

function ctx(patch?: Parameters<typeof testContent>[0]) {
  const content = testContent(patch);
  return { content, catalog: Catalog.initial(content), street: Street.initial(content) };
}

describe('wishKeyOf', () => {
  it("is the manual order's own line, and the common one for every other order", () => {
    const c = ctx((raw) => {
      raw.manualOrders[0]!.wishKey = 'order.m1.wish';
    });
    expect(wishKeyOf(issueOrder(0, c)!, c.content)).toBe('order.m1.wish');
    expect(wishKeyOf(issueOrder(5, c)!, c.content)).toBe('order.wish');
    expect(wishKeyOf(issueOrder(0, ctx())!, ctx().content)).toBe('order.wish');
  });
});

describe('the three manual orders of the slice (Ф8a)', () => {
  const content = loadGameContent();
  const c = { content, catalog: Catalog.initial(content), street: Street.initial(content) };

  it('come first, in order, each with a client of its own and a style the client loves', () => {
    const orders = [0, 1, 2].map((i) => issueOrder(i, c)!);
    expect(orders.map((o) => o.id)).toEqual(['slice_1', 'slice_2', 'slice_3']);
    expect(new Set(orders.map((o) => o.clientId)).size).toBe(3);
    expect(new Set(orders.map((o) => o.wishStyleId)).size).toBe(3);
    for (const o of orders) expect(clientOf(o, content).favoriteStyleId).toBe(o.wishStyleId);
    expect(issueOrder(3, c)!.id).toBe('gen_3');
  });

  it('say their own line, in both languages, with the style in it', () => {
    for (const i of [0, 1, 2]) {
      const key = wishKeyOf(issueOrder(i, c)!, content);
      expect(key).toBe(`order.slice_${i + 1}.wish`);
      expect((en as Record<string, string>)[key]).toContain('{style}');
      expect((ru as Record<string, string>)[key]).toContain('{style}');
    }
  });

  it('the first one is open and free of a trial: the order the tutorial is played in', () => {
    const first = issueOrder(0, c)!;
    expect(c.catalog.isStyleUnlocked(first.wishStyleId)).toBe(true);
    expect(first.trialStyleId).toBeNull();
  });
});

describe('issueOrder: manual first, then the generator (T5)', () => {
  it('hands out the hand-written order at its index, bound to the open house', () => {
    const order = issueOrder(0, ctx())!;
    expect(order).toMatchObject({
      id: 'm1',
      clientId: 'bob',
      wishStyleId: 'b',
      basePayout: 100,
      seed: 11,
    });
    expect(order.rooms.map((r) => r.id)).toEqual(['h1/r1']);
  });

  it('the manual order for a closed style carries the trial', () => {
    expect(issueOrder(0, ctx())!.trialStyleId).toBe('b');
  });

  it('generates later orders, and the same index always gives the same order', () => {
    const c = ctx();
    const a = issueOrder(5, c)!;
    expect(a.id).toBe('gen_5');
    expect(issueOrder(5, c)).toEqual(a);
    const ids = new Set([1, 2, 3, 4, 6, 7, 8].map((i) => JSON.stringify(issueOrder(i, c))));
    expect(ids.size).toBeGreaterThan(1);
  });

  it('a different base seed changes the generated orders', () => {
    const a = issueOrder(3, ctx())!;
    const b = issueOrder(
      3,
      ctx((raw) => void (raw.economy.generator.baseSeed = 43)),
    )!;
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });

  it('the wished style is the client favorite, and the order fits the template range', () => {
    const c = ctx();
    for (let i = 1; i < 40; i++) {
      const order = issueOrder(i, c)!;
      expect(order.wishStyleId).toBe(clientOf(order, c.content).favoriteStyleId);
      // r1 pays 100-200, r2 50-60; two rooms pay the sum of their bases times the 1.25 bonus.
      const reward =
        order.rooms.length === 2
          ? [Math.round(150 * 1.25), Math.round(260 * 1.25)]
          : order.rooms[0]!.roomTypeId === 'r2'
            ? [50, 60]
            : [100, 200];
      expect(order.basePayout).toBeGreaterThanOrEqual(reward[0]!);
      expect(order.basePayout).toBeLessThanOrEqual(reward[1]!);
    }
  });

  it('twoRoomChance 0 gives one room, 1 gives the two rooms of the open house in its order', () => {
    const single = ctx((raw) => void (raw.economy.generator.twoRoomChance = 0));
    const pairs = ctx((raw) => void (raw.economy.generator.twoRoomChance = 1));
    for (let i = 1; i < 30; i++) {
      expect(issueOrder(i, single)!.rooms).toHaveLength(1);
      expect(issueOrder(i, pairs)!.rooms.map((r) => r.id)).toEqual(['h1/r1', 'h1/r2']);
    }
  });

  it('a house with one room left gets a single-room order even when two are wanted', () => {
    const c = ctx((raw) => void (raw.economy.generator.twoRoomChance = 1));
    c.street.completeSlots([SL('h1/r1')]);
    for (let i = 1; i < 30; i++) {
      expect(issueOrder(i, c)!.rooms.map((r) => r.id)).toEqual(['h1/r2']);
    }
  });

  it('the pair pays the sum of the two bases times twoRoomBonus', () => {
    const c = ctx((raw) => {
      raw.economy.generator.twoRoomChance = 1;
      raw.economy.generator.twoRoomBonus = 2;
    });
    for (let i = 1; i < 30; i++) {
      const pay = issueOrder(i, c)!.basePayout;
      expect(pay).toBeGreaterThanOrEqual(2 * (100 + 50));
      expect(pay).toBeLessThanOrEqual(2 * (200 + 60));
    }
  });

  it('whether an order takes two rooms does not change its style or client', () => {
    const one = ctx((raw) => void (raw.economy.generator.twoRoomChance = 0));
    const two = ctx((raw) => void (raw.economy.generator.twoRoomChance = 1));
    for (let i = 1; i < 30; i++) {
      const a = issueOrder(i, one)!;
      const b = issueOrder(i, two)!;
      expect([a.wishStyleId, a.clientId, a.seed]).toEqual([b.wishStyleId, b.clientId, b.seed]);
    }
  });

  it('namedClientChance 0 hands every generated order to a guest, 1 to a named client', () => {
    const guests = ctx((raw) => void (raw.economy.generator.namedClientChance = 0));
    const named = ctx((raw) => void (raw.economy.generator.namedClientChance = 1));
    for (let i = 1; i < 40; i++) {
      const guest = issueOrder(i, guests)!;
      expect(guest.guestSeed).not.toBeNull();
      expect(guest.clientId).toBe(`guest_${i}`);
      expect(guests.content.clients.has(guest.clientId)).toBe(false);
      const order = issueOrder(i, named)!;
      expect(order.guestSeed).toBeNull();
      expect(named.content.clients.get(order.clientId)?.favoriteStyleId).toBe(order.wishStyleId);
    }
  });

  it('both kinds of client show up at the default chance, and the payout does not depend on it', () => {
    const c = ctx();
    const orders = Array.from({ length: 80 }, (_, i) => issueOrder(i + 1, c)!);
    expect(orders.some((o) => o.guestSeed === null)).toBe(true);
    expect(orders.some((o) => o.guestSeed !== null)).toBe(true);
    const other = ctx((raw) => void (raw.economy.generator.namedClientChance = 0));
    const payouts = (cx: typeof c) => orders.map((_, i) => issueOrder(i + 1, cx)!.basePayout);
    expect(payouts(other)).toEqual(payouts(c));
  });

  it('uses the two-room template while the house has two rooms, single rooms afterwards', () => {
    const c = ctx();
    const sizes = new Set(Array.from({ length: 30 }, (_, i) => issueOrder(i + 1, c)!.rooms.length));
    expect(sizes).toEqual(new Set([1, 2]));
    c.street.completeSlots([SL('h1/r1'), SL('h1/r2')]);
    for (let i = 1; i < 30; i++) expect(issueOrder(i, c)!.rooms).toHaveLength(1);
  });

  it('closedStyleChance 0 only asks for unlocked styles, 1 only for closed ones', () => {
    const open = ctx((raw) => void (raw.economy.generator.closedStyleChance = 0));
    const closed = ctx((raw) => void (raw.economy.generator.closedStyleChance = 1));
    for (let i = 1; i < 30; i++) {
      expect(issueOrder(i, open)!.wishStyleId).toBe('a');
      expect(issueOrder(i, open)!.trialStyleId).toBeNull();
      expect(['b', 'c']).toContain(issueOrder(i, closed)!.wishStyleId);
    }
  });

  it('gives a trial only while it is unspent', () => {
    const c = ctx((raw) => void (raw.economy.generator.closedStyleChance = 1));
    const before = issueOrder(7, c)!;
    expect(before.trialStyleId).toBe(before.wishStyleId);
  });

  it('never asks for a closed style once its trial is spent (no unwinnable orders)', () => {
    const c = ctx((raw) => void (raw.economy.generator.closedStyleChance = 1));
    c.catalog.consumeTrial(S('b'));
    for (let i = 1; i < 60; i++) {
      const order = issueOrder(i, c)!;
      expect(order.wishStyleId, `order ${i}`).not.toBe('b');
      // Whatever is asked for can be chosen: the style is open or carries its trial.
      expect(c.catalog.isStyleUnlocked(order.wishStyleId) || order.trialStyleId !== null).toBe(
        true,
      );
    }
  });

  it('with every trial spent only unlocked styles remain', () => {
    const c = ctx((raw) => void (raw.economy.generator.closedStyleChance = 1));
    c.catalog.consumeTrial(S('b'));
    c.catalog.consumeTrial(S('c'));
    for (let i = 1; i < 30; i++) expect(issueOrder(i, c)!.wishStyleId).toBe('a');
  });

  it('a bought style is requested again after its trial', () => {
    const c = ctx((raw) => void (raw.economy.generator.closedStyleChance = 0));
    c.catalog.consumeTrial(S('b'));
    c.catalog.unlockStyle(S('b'), 100);
    const wishes = new Set(Array.from({ length: 60 }, (_, i) => issueOrder(i + 1, c)!.wishStyleId));
    expect(wishes.has(S('b'))).toBe(true);
  });

  it('a manual order for a closed style with a spent trial yields to the generator', () => {
    const c = ctx();
    c.catalog.consumeTrial(S('b'));
    const order = issueOrder(0, c)!;
    expect(order.id).toBe('gen_0');
    expect(order.wishStyleId).not.toBe('b');
  });

  it('falls back to the other pool when the wanted one is empty', () => {
    const c = ctx((raw) => void (raw.economy.generator.closedStyleChance = 1));
    c.catalog.unlockStyle(S('b'), 100);
    c.catalog.unlockStyle(S('c'), 200);
    expect(issueOrder(9, c)).not.toBeNull();
  });

  it('skips a manual order that no longer fits the open house and generates instead', () => {
    const c = ctx();
    c.street.completeSlots([SL('h1/r1')]);
    // Only r2 is left in h1, so the r1 manual order cannot be placed.
    const order = issueOrder(0, c)!;
    expect(order.id).toBe('gen_0');
    expect(order.rooms.map((r) => r.id)).toEqual(['h1/r2']);
  });

  it('returns null when no template can cover what is left', () => {
    const c = ctx((raw) => void raw.orderTemplates.pop());
    c.street.completeSlots([SL('h1/r1')]);
    expect(issueOrder(0, c)).toBeNull();
  });

  it('returns null when the street is finished', () => {
    const c = ctx();
    c.street.completeSlots([SL('h1/r1'), SL('h1/r2')]);
    c.street.completeSlots([SL('h2/r1')]);
    expect(issueOrder(0, c)).toBeNull();
  });
});
