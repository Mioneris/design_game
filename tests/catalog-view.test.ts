import { describe, expect, it } from 'vitest';
import { describeCatalog } from '../src/application/catalog-view';
import { Catalog } from '../src/domain/catalog';
import { S, testContent } from './helpers/content';

describe('describeCatalog', () => {
  const content = testContent();

  it('lists every style with its state and price', () => {
    const catalog = Catalog.initial(content);
    const view = describeCatalog(catalog, content, 150);
    expect(view.styles.map((s) => [s.styleId, s.state, s.price, s.affordable])).toEqual([
      ['a', 'owned', 0, false],
      ['b', 'trial', 100, true],
      ['c', 'trial', 200, false],
    ]);
    expect(view.coins).toBe(150);
  });

  it('a spent trial makes the style plainly closed', () => {
    const catalog = Catalog.initial(content);
    catalog.consumeTrial(S('b'));
    expect(describeCatalog(catalog, content, 0).styles[1]?.state).toBe('closed');
  });

  it('shows the first style still to buy, or the one asked for', () => {
    const catalog = Catalog.initial(content);
    expect(describeCatalog(catalog, content, 0).selected.styleId).toBe('b');
    expect(describeCatalog(catalog, content, 0, S('c')).selected.styleId).toBe('c');
  });

  it('lists standard variants of the selected style per room, premium ones never', () => {
    const view = describeCatalog(Catalog.initial(content), content, 100, S('b'));
    expect(view.rooms.map((r) => r.roomTypeId)).toEqual(['r1', 'r2']);
    const ids = view.rooms.flatMap((r) => r.variants.map((v) => v.variantId));
    expect(ids).toContain('r1/z1_b');
    expect(ids.every((id) => !id.includes('premium'))).toBe(true);
    expect(view.rooms[0]?.variants.every((v) => v.price === 30 && v.affordable)).toBe(true);
  });

  it('an owned style has nothing left to list', () => {
    const view = describeCatalog(Catalog.initial(content), content, 0, S('a'));
    expect(view.selected.canBuy).toBe(false);
    expect(view.rooms).toEqual([]);
  });

  it('an unaffordable variant is marked, not hidden', () => {
    const view = describeCatalog(Catalog.initial(content), content, 10, S('b'));
    expect(view.rooms[0]?.variants.every((v) => !v.affordable)).toBe(true);
  });
});
