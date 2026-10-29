import { describe, expect, it } from 'vitest';
import { describeCatalog } from '../src/application/catalog-view';
import { describeGoal, positionsToBuy } from '../src/application/goal';
import { Catalog } from '../src/domain/catalog';
import { DomainError } from '../src/domain/errors';
import { purchaseStyle, purchaseTheme } from '../src/domain/purchase';
import { Wallet } from '../src/domain/wallet';
import { S, testContent } from './helpers/content';

// Prices of the test content: styles b 100, c 200; themes dusk 50, dawn 80; variants 30.
const content = testContent();

describe('world themes in the catalog', () => {
  it('starts on the free day with nothing bought', () => {
    const catalog = Catalog.initial(content);
    expect(catalog.theme).toBe('day');
    expect(catalog.isThemeUnlocked('day')).toBe(true);
    expect(catalog.isThemeUnlocked('dusk')).toBe(false);
  });

  it('buying a theme charges the wallet, puts the theme on and says so', () => {
    const catalog = Catalog.initial(content);
    const wallet = new Wallet(100);
    purchaseTheme(catalog, wallet, 'dusk');
    expect(wallet.balance).toBe(50);
    expect(catalog.theme).toBe('dusk');
    expect(catalog.pullEvents().map((e) => e.type)).toEqual(['ThemePurchased', 'ThemeSelected']);
  });

  it('refuses a theme the wallet cannot pay, a repeat and an unknown one, leaving everything as it was', () => {
    const catalog = Catalog.initial(content);
    const wallet = new Wallet(60);
    expect(() => purchaseTheme(catalog, wallet, 'dawn')).toThrow(DomainError);
    expect(wallet.balance).toBe(60);
    purchaseTheme(catalog, wallet, 'dusk');
    expect(() => purchaseTheme(catalog, wallet, 'dusk')).toThrow(DomainError);
    expect(() => purchaseTheme(catalog, wallet, 'nope')).toThrow(DomainError);
    expect(wallet.balance).toBe(10);
  });

  it('switching between the themes the player has is free; a closed one cannot be chosen', () => {
    const catalog = Catalog.initial(content);
    purchaseTheme(catalog, new Wallet(100), 'dusk');
    catalog.selectTheme('day');
    expect(catalog.theme).toBe('day');
    catalog.selectTheme('dusk');
    expect(catalog.theme).toBe('dusk');
    expect(() => catalog.selectTheme('dawn')).toThrow(DomainError);
  });

  it('survives a snapshot; ids the content no longer has fall back to the day', () => {
    const catalog = Catalog.initial(content);
    purchaseTheme(catalog, new Wallet(100), 'dusk');
    const restored = Catalog.restore(content, catalog.toSnapshot());
    expect(restored.theme).toBe('dusk');
    const stale = Catalog.restore(content, {
      ...catalog.toSnapshot(),
      unlockedThemes: ['gone'],
      theme: 'gone',
    });
    expect(stale.toSnapshot().unlockedThemes).toEqual([]);
    expect(stale.theme).toBe('day');
  });

  it('the catalog view lists the day first, then the themes sold', () => {
    const catalog = Catalog.initial(content);
    purchaseTheme(catalog, new Wallet(60), 'dusk');
    const view = describeCatalog(catalog, content, 70);
    expect(view.themes.map((t) => [t.themeId, t.price, t.owned, t.selected, t.affordable])).toEqual(
      [
        ['day', 0, true, false, false],
        ['dusk', 50, true, true, false],
        ['dawn', 80, false, false, false],
      ],
    );
  });
});

describe('the goal bar', () => {
  it('aims at the cheapest purchase the coins do not cover, among styles and themes', () => {
    const catalog = Catalog.initial(content);
    // Left to buy: dusk 50, dawn 80, style b 100, style c 200 (variants of 30 do not count).
    expect(positionsToBuy(catalog, content).map((p) => p.id)).toEqual(['b', 'c', 'dusk', 'dawn']);
    expect(describeGoal(catalog, content, 0)).toMatchObject({
      kind: 'theme',
      id: 'dusk',
      remaining: 50,
      progress: 0,
      affordable: false,
    });
    expect(describeGoal(catalog, content, 60)).toMatchObject({ id: 'dawn', remaining: 20 });
    expect(describeGoal(catalog, content, 60)?.progress).toBeCloseTo(0.75);
  });

  it('with the coins covering everything left, the bar is full on the cheapest', () => {
    const catalog = Catalog.initial(content);
    expect(describeGoal(catalog, content, 500)).toMatchObject({
      id: 'dusk',
      remaining: 0,
      progress: 1,
      affordable: true,
    });
  });

  it('is gone when the whole catalog is bought', () => {
    const catalog = Catalog.initial(content);
    const wallet = new Wallet(1000);
    for (const id of ['b', 'c']) purchaseStyle(catalog, wallet, S(id));
    for (const id of ['dusk', 'dawn']) purchaseTheme(catalog, wallet, id);
    expect(describeGoal(catalog, content, wallet.balance)).toBeNull();
  });

  it('variants of closed styles count only when the economy says so', () => {
    const catalog = Catalog.initial(content);
    const only = positionsToBuy(catalog, content, true).filter((p) => p.kind === 'variant');
    expect(only.length).toBeGreaterThan(0);
    expect(positionsToBuy(catalog, content, false).some((p) => p.kind === 'variant')).toBe(false);
  });
});
