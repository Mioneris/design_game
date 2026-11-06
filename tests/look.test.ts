import { describe, expect, it } from 'vitest';
import { lookOf } from '../src/domain/look';
import { offerGift, premiumLooks } from '../src/domain/premium';
import { S, SL, Z, premiumId, testContent } from './helpers/content';
import { roomTypeId, type StyleId, type VariantId } from '../src/domain/ids';
import type { Order } from '../src/domain/order';

/** Every recipe of the zone z1 has a second form of its slot "main". */
const content = testContent((raw) => {
  for (const recipe of raw.recipes) {
    if (recipe.zoneId === 'z1') recipe.altForms = { main: [`${recipe.parts['main']}-v2`] };
  }
});

const variant = (style: string) => {
  const found = content.variants.get(`r1/z1_${style}` as never);
  if (found?.tier !== 'standard') throw new Error('no standard variant');
  return found;
};

describe('lookOf: recipe A or B and the form of a slot, from the order', () => {
  it('is the same on every call for the same order, room and zone', () => {
    for (let seed = 1; seed < 20; seed++) {
      expect(lookOf(variant('a'), seed, SL('h1/r1'), content)).toEqual(
        lookOf(variant('a'), seed, SL('h1/r1'), content),
      );
    }
  });

  it('shows recipe A in some orders and B in others, and both forms of a slot', () => {
    const picks = [...Array(60).keys()].map((seed) =>
      lookOf(variant('a'), seed, SL('h1/r1'), content),
    );
    expect(new Set(picks.map((r) => r.id.split('~')[0])).size).toBe(2);
    expect(new Set(picks.map((r) => r.parts['main'])).size).toBeGreaterThan(2);
    // The form is one of the recipe's own: the default or the second one.
    for (const recipe of picks) expect(recipe.parts['main']).toMatch(/^z1-main-.*?(-v2)?$/);
  });

  it('all styles of a zone show the same recipe and form, so the tray compares like with like', () => {
    for (let seed = 1; seed < 30; seed++) {
      const key = (style: string) => lookOf(variant(style), seed, SL('h1/r1'), content).id;
      const tail = (id: string) => id.replace(/^r1\/z1_[abc]/, '');
      expect(tail(key('b'))).toBe(tail(key('a')));
      expect(tail(key('c'))).toBe(tail(key('a')));
    }
  });

  it('is another draw for another room slot or zone', () => {
    const a = [...Array(40).keys()].map((s) => lookOf(variant('a'), s, SL('h1/r1'), content).id);
    const b = [...Array(40).keys()].map((s) => lookOf(variant('a'), s, SL('h2/r1'), content).id);
    expect(a).not.toEqual(b);
  });

  it('a zone without a second form only decides between the recipes', () => {
    const z2 = content.variants.get('r1/z2_a' as never)!;
    for (let seed = 0; seed < 30; seed++) {
      expect(lookOf(z2, seed, SL('h1/r1'), content).id).toMatch(/^r1\/z2_a(_b)?$/);
    }
  });

  it('a premium look is its own recipe', () => {
    const look = content.variants.get(premiumId('r1', 'z1', 'a', 'pb', 'rose'))!;
    expect(lookOf(look, 1, SL('h1/r1'), content).id).toBe('r1/z1_a_pb');
  });
});

describe('offerGift: the looks a watched ad offers', () => {
  const order = (seed: number, style = 'a'): Pick<Order, 'seed'> & { wishStyleId: StyleId } => ({
    seed,
    wishStyleId: S(style),
  });
  const offer = (seed: number, style = 'a', zone = 'z1', recent: VariantId[] = []) =>
    offerGift(order(seed, style), SL('h1/r1'), roomTypeId('r1'), Z(zone), content, recent);

  it('is of the style of the client, whether that style is open or not', () => {
    for (const style of ['a', 'b', 'c']) {
      for (const look of offer(7, style)) expect(look.styleId).toBe(S(style));
    }
  });

  it('is the same for the same order and zone and reaches every look', () => {
    expect(offer(7).map((v) => v.id)).toEqual(offer(7).map((v) => v.id));
    const seen = new Set([...Array(80).keys()].flatMap((seed) => offer(seed).map((v) => v.id)));
    expect(seen.size).toBe(premiumLooks(content, roomTypeId('r1'), Z('z1'), S('a')).length);
  });

  it('offers three different looks with at least two recipes among them', () => {
    for (let seed = 0; seed < 60; seed++) {
      const looks = offer(seed);
      expect(looks).toHaveLength(3);
      expect(new Set(looks.map((v) => v.id)).size).toBe(3);
      expect(new Set(looks.map((v) => v.recipeId)).size).toBeGreaterThanOrEqual(2);
    }
  });

  it('keeps the looks shown lately out while enough others remain', () => {
    const first = offer(3).map((v) => v.id);
    const second = offer(3, 'a', 'z1', first).map((v) => v.id);
    // Four looks in the test content: one is new, the other two have to come back.
    expect(second.filter((id) => !first.includes(id))).toHaveLength(1);
    const wide = offer(3, 'a', 'z1', [first[0]!]).map((v) => v.id);
    expect(wide).not.toContain(first[0]);
  });

  it('offers what there is when the zone has fewer looks than asked for', () => {
    const small = testContent((raw) => {
      raw.economy.rewarded.gift.options = 5;
    });
    expect(offerGift(order(1), SL('h1/r1'), roomTypeId('r1'), Z('z1'), small, [])).toHaveLength(4);
  });

  it('follows economy.json for the size and the variety of the offer', () => {
    const custom = testContent((raw) => {
      raw.economy.rewarded.gift.options = 2;
      raw.economy.rewarded.gift.minRecipes = 1;
    });
    for (let seed = 0; seed < 20; seed++) {
      expect(
        offerGift(order(seed), SL('h1/r1'), roomTypeId('r1'), Z('z1'), custom, []),
      ).toHaveLength(2);
    }
  });

  it('fails loudly when the style has no premium look in the zone', () => {
    expect(() => offer(1, 'nope')).toThrowError(/No premium look/);
  });
});
