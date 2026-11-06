import { describe, expect, it } from 'vitest';
import { Catalog } from '../src/domain/catalog';
import { clientOf } from '../src/domain/guest';
import { loadGameContent } from '../src/content';
import en from '../src/content/i18n/en.json';
import ru from '../src/content/i18n/ru.json';
import { mainStyleOf, wishKeyOf, type Order } from '../src/domain/order';
import {
  boostAfterPurchase,
  EMPTY_STYLE_MEMORY,
  issueOrder,
  rememberOrder,
  type IssueContext,
  type StyleMemory,
} from '../src/domain/order-issuer';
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
    expect(orders.map((o) => o.id)).toEqual(['first_bathroom', 'slice_2', 'slice_3']);
    expect(new Set(orders.map((o) => o.clientId)).size).toBe(3);
    expect(new Set(orders.map((o) => mainStyleOf(o))).size).toBe(3);
    for (const o of orders) expect(clientOf(o, content).favoriteStyleId).toBe(mainStyleOf(o));
    expect(issueOrder(3, c)!.id).toBe('gen_3');
  });

  it('say their own line, in both languages, with the style in it', () => {
    for (const i of [0, 1, 2]) {
      const key = wishKeyOf(issueOrder(i, c)!, content);
      expect(key).toBe(i === 0 ? 'order.first_bathroom.wish' : `order.slice_${i + 1}.wish`);
      expect((en as Record<string, string>)[key]).toContain('{style}');
      expect((ru as Record<string, string>)[key]).toContain('{style}');
    }
  });

  it('the first one is open and free of a trial, in the bathroom (Р7)', () => {
    const first = issueOrder(0, c)!;
    expect(first.rooms.map((r) => r.roomTypeId)).toEqual(['bathroom']);
    expect(c.catalog.isStyleUnlocked(mainStyleOf(first))).toBe(true);
    expect(first.trialStyleId).toBeNull();
  });
});

describe('issueOrder: manual first, then the generator (T5)', () => {
  it('hands out the hand-written order at its index, bound to the open house', () => {
    const order = issueOrder(0, ctx())!;
    expect(order).toMatchObject({ id: 'm1', clientId: 'bob', basePayout: 100, seed: 11 });
    expect(order.rooms.map((r) => r.wishStyleId)).toEqual(['b']);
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
      expect(mainStyleOf(order)).toBe(clientOf(order, c.content).favoriteStyleId);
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
      expect([mainStyleOf(a), a.clientId, a.seed]).toEqual([mainStyleOf(b), b.clientId, b.seed]);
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
      expect(named.content.clients.get(order.clientId)?.favoriteStyleId).toBe(mainStyleOf(order));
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
      expect(mainStyleOf(issueOrder(i, open)!)).toBe('a');
      expect(issueOrder(i, open)!.trialStyleId).toBeNull();
      expect(['b', 'c']).toContain(mainStyleOf(issueOrder(i, closed)!));
    }
  });

  it('gives a trial only while it is unspent', () => {
    const c = ctx((raw) => void (raw.economy.generator.closedStyleChance = 1));
    const before = issueOrder(7, c)!;
    expect(before.trialStyleId).toBe(mainStyleOf(before));
  });

  it('never asks for a closed style once its trial is spent (no unwinnable orders)', () => {
    const c = ctx((raw) => void (raw.economy.generator.closedStyleChance = 1));
    c.catalog.consumeTrial(S('b'));
    for (let i = 1; i < 60; i++) {
      const order = issueOrder(i, c)!;
      expect(mainStyleOf(order), `order ${i}`).not.toBe('b');
      // Whatever is asked for can be chosen: the style is open or carries its trial.
      expect(c.catalog.isStyleUnlocked(mainStyleOf(order)) || order.trialStyleId !== null).toBe(
        true,
      );
    }
  });

  it('with every trial spent only unlocked styles remain', () => {
    const c = ctx((raw) => void (raw.economy.generator.closedStyleChance = 1));
    c.catalog.consumeTrial(S('b'));
    c.catalog.consumeTrial(S('c'));
    for (let i = 1; i < 30; i++) expect(mainStyleOf(issueOrder(i, c)!)).toBe('a');
  });

  it('a bought style is requested again after its trial', () => {
    const c = ctx((raw) => void (raw.economy.generator.closedStyleChance = 0));
    c.catalog.consumeTrial(S('b'));
    c.catalog.unlockStyle(S('b'), 100);
    const wishes = new Set(
      Array.from({ length: 60 }, (_, i) => mainStyleOf(issueOrder(i + 1, c)!)),
    );
    expect(wishes.has(S('b'))).toBe(true);
  });

  it('a manual order for a closed style with a spent trial yields to the generator', () => {
    const c = ctx();
    c.catalog.consumeTrial(S('b'));
    const order = issueOrder(0, c)!;
    expect(order.id).toBe('gen_0');
    expect(mainStyleOf(order)).not.toBe('b');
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

describe('the styles of the orders (Р7)', () => {
  /** A context with these styles open, the others closed with their trial unspent. */
  function withOpen(open: string[], patch?: Parameters<typeof testContent>[0]) {
    const c = ctx(patch);
    for (const s of open) if (!c.catalog.isStyleUnlocked(S(s))) c.catalog.unlockStyle(S(s), 1);
    return c;
  }
  const at = (c: ReturnType<typeof ctx>, styles: StyleMemory, i: number): Order =>
    issueOrder(i, { ...c, styles } satisfies IssueContext)!;
  /** Plays `n` generated orders from `from`, remembering each: their main styles. */
  function run(c: ReturnType<typeof ctx>, memory: StyleMemory, from: number, n: number) {
    let styles = memory;
    const out: string[] = [];
    for (let i = from; i < from + n; i++) {
      const order = at(c, styles, i);
      styles = rememberOrder(styles, order);
      out.push(mainStyleOf(order));
    }
    return { styles: out, memory: styles };
  }
  const RULES = { orders: 3, weight: 0.6 };

  it('the next generated order after a purchase is in the bought style, at any index', () => {
    const c = withOpen(['a', 'b']);
    const bought = boostAfterPurchase(EMPTY_STYLE_MEMORY, S('b'), RULES);
    for (let i = 1; i < 80; i++) expect(mainStyleOf(at(c, bought, i)), `index ${i}`).toBe('b');
  });

  it('then the boost: the bought style comes more often for `orders` orders, then as before', () => {
    const c = withOpen(['a', 'b', 'c']);
    const boosted = { history: [], boost: { styleId: S('b'), guaranteed: false, left: 3 } };
    const share = (memory: StyleMemory) =>
      Array.from({ length: 400 }, (_, i) => mainStyleOf(at(c, memory, i + 1))).filter(
        (s) => s === 'b',
      ).length / 400;
    expect(share(boosted)).toBeGreaterThan(0.6);
    expect(share(EMPTY_STYLE_MEMORY)).toBeLessThan(0.45);
    let memory = boostAfterPurchase(EMPTY_STYLE_MEMORY, S('b'), RULES);
    const left: (number | null)[] = [];
    for (let i = 1; i <= 5; i++) {
      memory = rememberOrder(memory, at(c, memory, i));
      left.push(memory.boost ? memory.boost.left : null);
    }
    // The guaranteed order, then three boosted ones, then nothing.
    expect(left).toEqual([3, 2, 1, null, null]);
  });

  it('a manual order does not spend the boost', () => {
    const c = withOpen(['a', 'b']);
    const bought = boostAfterPurchase(EMPTY_STYLE_MEMORY, S('b'), RULES);
    expect(rememberOrder(bought, issueOrder(0, c)!).boost).toEqual(bought.boost);
  });

  it('never the same main style three times in a row while another is open', () => {
    for (const open of [
      ['a', 'b'],
      ['a', 'b', 'c'],
    ]) {
      const c = withOpen(open);
      const { styles } = run(c, EMPTY_STYLE_MEMORY, 1, 300);
      for (let i = 2; i < styles.length; i++) {
        const three = new Set(styles.slice(i - 2, i + 1));
        expect(
          three.size,
          `orders ${i - 1}..${i + 1}: ${styles.slice(i - 2, i + 1)}`,
        ).toBeGreaterThan(1);
      }
    }
  });

  it('with one open style and no trial left it may repeat: nothing else can be played', () => {
    const c = ctx();
    c.catalog.consumeTrial(S('b'));
    c.catalog.consumeTrial(S('c'));
    expect(new Set(run(c, EMPTY_STYLE_MEMORY, 1, 20).styles)).toEqual(new Set(['a']));
  });

  it('a pair may want two styles when two are open; mixedRoomsChance 0 keeps one', () => {
    const pair = (chance: number) =>
      withOpen(['a', 'b', 'c'], (raw) => {
        raw.economy.generator.twoRoomChance = 1;
        raw.economy.generator.mixedRoomsChance = chance;
      });
    const mixed = pair(1);
    const plain = pair(0);
    for (let i = 1; i < 40; i++) {
      const a = at(mixed, EMPTY_STYLE_MEMORY, i);
      expect(a.rooms).toHaveLength(2);
      expect(a.rooms[0]!.wishStyleId).not.toBe(a.rooms[1]!.wishStyleId);
      const b = at(plain, EMPTY_STYLE_MEMORY, i);
      expect(b.rooms[0]!.wishStyleId).toBe(b.rooms[1]!.wishStyleId);
    }
    const half = pair(0.5);
    const kinds = new Set(
      Array.from({ length: 60 }, (_, i) => {
        const o = at(half, EMPTY_STYLE_MEMORY, i + 1);
        return o.rooms[0]!.wishStyleId === o.rooms[1]!.wishStyleId;
      }),
    );
    expect(kinds).toEqual(new Set([true, false]));
  });

  it('with one style open a pair is never mixed', () => {
    const c = ctx((raw) => {
      raw.economy.generator.twoRoomChance = 1;
      raw.economy.generator.mixedRoomsChance = 1;
    });
    for (let i = 1; i < 40; i++) {
      const o = at(c, EMPTY_STYLE_MEMORY, i);
      expect(o.rooms[0]!.wishStyleId).toBe(o.rooms[1]!.wishStyleId);
    }
  });

  it('of two different styles at most one is a trial, and the order carries it', () => {
    const c = withOpen(['a', 'b'], (raw) => {
      raw.economy.generator.twoRoomChance = 1;
      raw.economy.generator.mixedRoomsChance = 1;
      raw.economy.generator.closedStyleChance = 0.5;
    });
    let trials = 0;
    for (let i = 1; i < 200; i++) {
      const o = at(c, EMPTY_STYLE_MEMORY, i);
      const closed = o.rooms.filter((r) => !c.catalog.isStyleUnlocked(r.wishStyleId));
      expect(closed.length).toBeLessThanOrEqual(1);
      expect(o.trialStyleId).toBe(closed[0]?.wishStyleId ?? null);
      trials += closed.length;
    }
    expect(trials).toBeGreaterThan(0);
  });

  it('never asks for a style that cannot be played, whatever the catalog and the memory', () => {
    const states: [string[], string[]][] = [
      [['a'], []],
      [['a'], ['b']],
      [['a'], ['b', 'c']],
      [['a', 'b'], ['c']],
      [['a', 'c'], []],
    ];
    for (const [open, spent] of states) {
      const c = withOpen(open, (raw) => {
        raw.economy.generator.twoRoomChance = 0.5;
        raw.economy.generator.mixedRoomsChance = 1;
      });
      for (const s of spent) c.catalog.consumeTrial(S(s));
      const memories: StyleMemory[] = [
        EMPTY_STYLE_MEMORY,
        { history: ['a', 'a'].map(S), boost: null },
        // A boost of a style that is not open any more (an old save) is ignored.
        { history: [], boost: { styleId: S('c'), guaranteed: true, left: 3 } },
      ];
      for (const memory of memories) {
        for (let i = 1; i < 60; i++) {
          for (const room of at(c, memory, i).rooms) {
            const style = room.wishStyleId;
            expect(
              c.catalog.isStyleUnlocked(style) || c.catalog.isTrialAvailable(style),
              `${open}/${spent}: ${style}`,
            ).toBe(true);
          }
        }
      }
    }
  });
});
