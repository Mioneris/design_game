import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadGameContent } from '../src/content';
import { layoutDirt } from '../src/domain/cleaning';
import type { FixedCleaning, ManualOrder } from '../src/domain/content';
import { clientId, orderId, roomTypeId, slotId, styleId } from '../src/domain/ids';
import type { Order } from '../src/domain/order';
import { OrderSession } from '../src/domain/order-session';

// Р6a «витрина»: the manual orders 2 and 3 have a fixed set of cleaning; nothing else changes.
const content = loadGameContent();
const manual = (id: string): ManualOrder => content.manualOrders.find((m) => m.id === id)!;

/** The order of a manual order, on any seed (the shipped one, or another to prove the set holds). */
function orderOf(m: ManualOrder, seed: number = m.seed): Order {
  return {
    id: m.id,
    clientId: m.clientId,
    guestSeed: null,
    rooms: m.roomTypeIds.map((roomTypeId, i) => ({
      id: slotId(`h/${i}`),
      roomTypeId,
      wishStyleId: m.wishStyleId,
    })),
    basePayout: m.basePayout,
    trialStyleId: null,
    seed: seed,
  };
}

const idsOf = (order: Order): string[] =>
  OrderSession.start(order, content)
    .rooms[0]!.toSnapshot()
    .tasks.map((t) => t.id);
const removals = (ids: string[]) => ids.filter((id) => !/^(trash|stain)_/.test(id)).sort();
const count = (ids: string[], kind: string) => ids.filter((id) => id.startsWith(kind)).length;

describe('manual orders 2 and 3: a fixed set of cleaning (Р6a)', () => {
  const kitchen = content.roomTypes.get(roomTypeId('kitchen'))!;
  const bedroom = content.roomTypes.get(roomTypeId('bedroom'))!;
  const allFurniture = (room: typeof kitchen) =>
    room.removals.furniture.map((f) => `furniture:${f.id}`);

  it('slice_2 (Boris, kitchen): all the old furniture, one wall, no floor, at any seed', () => {
    const want = [...allFurniture(kitchen), 'wallpaper:L'].sort();
    for (let seed = 0; seed < 300; seed++) {
      expect(removals(idsOf(orderOf(manual('slice_2'), seed)))).toEqual(want);
    }
  });

  it('slice_3 (Chloe, bedroom): all the old furniture, one wall, the floor, at any seed', () => {
    const want = [...allFurniture(bedroom), 'floor:main', 'wallpaper:L'].sort();
    for (let seed = 0; seed < 300; seed++) {
      expect(removals(idsOf(orderOf(manual('slice_3'), seed)))).toEqual(want);
    }
  });

  it('trash and stains keep the usual ranges, and the layout they had before the fixed set', () => {
    for (const id of ['slice_2', 'slice_3']) {
      const m = manual(id);
      const room = content.roomTypes.get(m.roomTypeIds[0]!)!;
      for (let seed = 0; seed < 200; seed++) {
        const tasks = layoutDirt(room, seed, content.economy.cleaning, {
          fixed: m.cleaning!,
        });
        const plain = layoutDirt(room, seed, content.economy.cleaning);
        const spots = (list: typeof tasks) =>
          list.filter((t) => t.kind === 'trash' || t.kind === 'stain').map((t) => t.toSnapshot());
        expect(spots(tasks)).toEqual(spots(plain));
        const ids = tasks.map((t) => t.id);
        expect(count(ids, 'trash_')).toBeGreaterThanOrEqual(room.dirtCounts.trash.min);
        expect(count(ids, 'trash_')).toBeLessThanOrEqual(room.dirtCounts.trash.max);
        expect(count(ids, 'stain_')).toBeGreaterThanOrEqual(room.dirtCounts.stain.min);
        expect(count(ids, 'stain_')).toBeLessThanOrEqual(room.dirtCounts.stain.max);
      }
    }
  });

  it('the worst of the two has at most 21 tasks (as in Ф10)', () => {
    const worst = (m: ManualOrder): number => {
      const room = content.roomTypes.get(m.roomTypeIds[0]!)!;
      const fixed = m.cleaning as FixedCleaning;
      return (
        room.dirtCounts.trash.max +
        room.dirtCounts.stain.max +
        room.removals.furniture.length +
        fixed.wallpaper.length +
        (fixed.floor ? 1 : 0)
      );
    };
    expect(worst(manual('slice_2'))).toBe(19);
    expect(worst(manual('slice_3'))).toBe(17);
  });

  it('the shipped seeds give these orders', () => {
    expect(idsOf(orderOf(manual('slice_2')))).toHaveLength(17);
    expect(idsOf(orderOf(manual('slice_3')))).toHaveLength(14);
  });
});

describe('what the fixed set leaves alone', () => {
  it('first_bathroom (Anna, Р7): 2 trash, 1 stain, no furniture, tiled walls and floor, any seed', () => {
    for (let seed = 0; seed < 300; seed++) {
      const ids = idsOf(orderOf(manual('first_bathroom'), seed));
      expect(count(ids, 'trash_')).toBe(2);
      expect(count(ids, 'stain_')).toBe(1);
      expect(removals(ids)).toEqual(['floor:main', 'wallpaper:L', 'wallpaper:R']);
    }
    expect(content.roomTypes.get(roomTypeId('bathroom'))!.tiled).toBe(true);
  });

  it('first_bathroom stands furnished in curtains, light and plants of its style', () => {
    const session = OrderSession.start(orderOf(manual('first_bathroom')), content);
    const chosen = session.rooms[0]!.selections();
    expect([...chosen.keys()].sort()).toEqual(['curtains', 'light', 'plants']);
    for (const id of chosen.values()) expect(content.variants.get(id)!.styleId).toBe('scandi');
    expect(session.presetZones).toEqual(['curtains', 'light', 'plants']);
  });

  it('generated orders are laid out exactly as before Р6a', () => {
    // Fingerprint of 1200 generated rooms (4 room types × 300 seeds), taken on the code before Р6a.
    // A change to rooms.json or economy.json moves it too: then take it again on purpose.
    const lines: string[] = [];
    for (const id of ['living', 'kitchen', 'bedroom', 'bathroom']) {
      for (let seed = 0; seed < 300; seed++) {
        const order: Order = {
          id: orderId(`gen_${seed}`),
          clientId: clientId('anna'),
          guestSeed: null,
          rooms: [
            { id: slotId('h/x'), roomTypeId: roomTypeId(id), wishStyleId: styleId('scandi') },
          ],
          basePayout: 100,
          trialStyleId: null,
          seed: seed,
        };
        const tasks = OrderSession.start(order, content).rooms[0]!.toSnapshot().tasks;
        lines.push(tasks.map((t) => `${t.id}@${t.u},${t.v}`).join(' '));
      }
    }
    expect(createHash('sha256').update(lines.join('\n')).digest('hex')).toBe(
      'f11a892429d56c094f55a59b49d583ab6fff8fe368c32555428df90bdc2eb150',
    );
  });
});
