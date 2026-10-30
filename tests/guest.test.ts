import { describe, expect, it } from 'vitest';
import { loadGameContent } from '../src/content';
import { clientId, orderId, roomTypeId, slotId, styleId } from '../src/domain/ids';
import { clientOf, generateGuest } from '../src/domain/guest';
import type { Order } from '../src/domain/order';
import { DomainError } from '../src/domain/errors';

const content = loadGameContent();
const loft = styleId('loft');

describe('generated clients', () => {
  it('the same seed and favorite give the same guest; another seed gives another', () => {
    const a = generateGuest(clientId('guest_1'), 99, loft, content);
    expect(generateGuest(clientId('guest_1'), 99, loft, content)).toEqual(a);
    expect(generateGuest(clientId('guest_1'), 100, loft, content)).not.toEqual(a);
  });

  it('likes the favorite style and a different second one; the name comes from the pool', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const g = generateGuest(clientId(`guest_${seed}`), seed, loft, content);
      expect(g.favoriteStyleId).toBe(loft);
      expect(g.secondaryStyleId).not.toBe(loft);
      expect(content.styles.has(g.secondaryStyleId)).toBe(true);
      expect(content.appearance.nameKeys).toContain(g.nameKey);
    }
  });

  it('shows up with the look the appearance generator makes', () => {
    const g = generateGuest(clientId('guest_1'), 5, loft, content);
    expect(content.appearance.skins).toContain(g.portrait.skin);
  });

  const base: Order = {
    id: orderId('gen_4'),
    clientId: clientId('guest_4'),
    guestSeed: 8,
    rooms: [{ id: slotId('house_01/living'), roomTypeId: roomTypeId('living') }],
    wishStyleId: loft,
    basePayout: 100,
    trialStyleId: null,
    seed: 1,
  };

  it('clientOf rebuilds a guest from the order and finds a named client by id', () => {
    expect(clientOf(base, content)).toEqual(generateGuest(base.clientId, 8, loft, content));
    const named = clientOf({ ...base, clientId: clientId('anna'), guestSeed: null }, content);
    expect(named.id).toBe('anna');
  });

  it('clientOf rejects a named client that content does not have', () => {
    expect(() =>
      clientOf({ ...base, clientId: clientId('nobody'), guestSeed: null }, content),
    ).toThrow(DomainError);
  });
});

describe('the look agrees with the name', () => {
  const facial = new Set(
    content.appearance.accessories.filter((a) => a.slot === 'facial').map((a) => a.id),
  );

  it('no moustache, beard or goatee on a guest whose name may not wear one (Вера, 30.10.2026)', () => {
    let checked = 0;
    for (let seed = 1; seed <= 2000; seed++) {
      const g = generateGuest(clientId(`guest_${seed}`), seed, loft, content);
      if (content.appearance.facialNameKeys.includes(g.nameKey)) continue;
      checked++;
      expect(
        g.portrait.accessories.filter((id) => facial.has(id)),
        g.nameKey,
      ).toEqual([]);
    }
    expect(checked).toBeGreaterThan(500);
  });

  it('the names that may wear facial hair still get it sometimes', () => {
    const some = Array.from({ length: 2000 }, (_, i) =>
      generateGuest(clientId(`guest_${i}`), i + 1, loft, content),
    ).some((g) => g.portrait.accessories.some((id) => facial.has(id)));
    expect(some).toBe(true);
  });

  it('every name of facialNameKeys is a guest name', () => {
    for (const key of content.appearance.facialNameKeys)
      expect(content.appearance.nameKeys).toContain(key);
  });
});
