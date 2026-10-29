import { describe, expect, it } from 'vitest';
import { Catalog } from '../src/domain/catalog';
import { DomainError } from '../src/domain/errors';
import { purchaseStyle, purchaseVariant } from '../src/domain/purchase';
import { Wallet } from '../src/domain/wallet';
import { S, premiumId, testContent, V } from './helpers/content';

describe('Wallet', () => {
  it('credits and debits with events', () => {
    const wallet = new Wallet(10);
    wallet.credit(5);
    wallet.debit(12);
    expect(wallet.balance).toBe(3);
    expect(wallet.pullEvents()).toEqual([
      { type: 'WalletCredited', amount: 5, balance: 15 },
      { type: 'WalletDebited', amount: 12, balance: 3 },
    ]);
  });

  it('refuses to go below zero and keeps the balance', () => {
    const wallet = new Wallet(5);
    expect(() => wallet.debit(6)).toThrow(DomainError);
    expect(wallet.balance).toBe(5);
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects amount %s', (amount) => {
    expect(() => new Wallet().credit(amount)).toThrow(DomainError);
  });
});

describe('Catalog', () => {
  const content = testContent();

  it('starts with the default-unlocked styles only', () => {
    const catalog = Catalog.initial(content);
    expect(catalog.isStyleUnlocked(S('a'))).toBe(true);
    expect(catalog.isStyleUnlocked(S('b'))).toBe(false);
  });

  it('owns standard variants of unlocked styles, never premium ones', () => {
    const catalog = Catalog.initial(content);
    expect(catalog.isOwned(content.variants.get(V('r1/z1_a'))!)).toBe(true);
    expect(catalog.isOwned(content.variants.get(V('r1/z1_b'))!)).toBe(false);
    expect(catalog.isOwned(content.variants.get(premiumId('r1', 'z1', 'a'))!)).toBe(false);
  });

  it('a trial is available once per closed style', () => {
    const catalog = Catalog.initial(content);
    expect(catalog.isTrialAvailable(S('b'))).toBe(true);
    expect(catalog.isTrialAvailable(S('a'))).toBe(false);
    catalog.consumeTrial(S('b'));
    expect(catalog.isTrialAvailable(S('b'))).toBe(false);
    expect(catalog.pullEvents()).toEqual([
      { type: 'TrialConsumed', styleId: 'b' },
      { type: 'StylePurchaseOffered', styleId: 'b', price: 100 },
    ]);
  });

  it('spending a spent trial again is a no-op', () => {
    const catalog = Catalog.initial(content);
    catalog.consumeTrial(S('b'));
    catalog.pullEvents();
    catalog.consumeTrial(S('b'));
    expect(catalog.pullEvents()).toEqual([]);
  });

  it('restores from a snapshot and drops ids the content no longer has', () => {
    const catalog = Catalog.restore(content, {
      unlockedStyles: [S('a'), S('gone')],
      unlockedVariants: [V('r1/z1_b'), V('gone/x')],
      usedTrials: [S('c'), S('gone')],
      unlockedThemes: [],
      theme: 'day',
    });
    expect(catalog.toSnapshot()).toEqual({
      unlockedStyles: ['a'],
      unlockedVariants: ['r1/z1_b'],
      usedTrials: ['c'],
      unlockedThemes: [],
      theme: 'day',
    });
  });
});

describe('purchases', () => {
  const content = testContent();

  it('buying a style charges the wallet and unlocks it', () => {
    const catalog = Catalog.initial(content);
    const wallet = new Wallet(150);
    purchaseStyle(catalog, wallet, S('b'));
    expect(wallet.balance).toBe(50);
    expect(catalog.isStyleUnlocked(S('b'))).toBe(true);
    expect(catalog.pullEvents()).toEqual([{ type: 'StylePurchased', styleId: 'b', price: 100 }]);
  });

  it('a failed purchase changes nothing', () => {
    const catalog = Catalog.initial(content);
    const wallet = new Wallet(99);
    expect(() => purchaseStyle(catalog, wallet, S('b'))).toThrowError(/Need 100/);
    expect(wallet.balance).toBe(99);
    expect(catalog.isStyleUnlocked(S('b'))).toBe(false);
  });

  it('cannot buy an owned style twice', () => {
    const catalog = Catalog.initial(content);
    expect(() => purchaseStyle(catalog, new Wallet(500), S('a'))).toThrow(DomainError);
  });

  it('buys a single variant of a closed style', () => {
    const catalog = Catalog.initial(content);
    const wallet = new Wallet(40);
    purchaseVariant(catalog, wallet, content, V('r1/z1_b'));
    expect(wallet.balance).toBe(10);
    expect(catalog.isOwned(content.variants.get(V('r1/z1_b'))!)).toBe(true);
    expect(catalog.isOwned(content.variants.get(V('r1/z2_b'))!)).toBe(false);
  });

  it('premium variants are not for sale', () => {
    const catalog = Catalog.initial(content);
    expect(() =>
      purchaseVariant(catalog, new Wallet(500), content, premiumId('r1', 'z1', 'a')),
    ).toThrowError(/premium/);
  });
});
