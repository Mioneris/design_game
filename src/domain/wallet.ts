import { DomainError } from './errors';
import { EventSource } from './events';
import type { Coins } from './ids';

export class Wallet extends EventSource {
  constructor(private coins: Coins = 0) {
    super();
    assertAmount(coins, true);
  }

  get balance(): Coins {
    return this.coins;
  }

  credit(amount: Coins): void {
    assertAmount(amount);
    this.coins += amount;
    this.record({ type: 'WalletCredited', amount, balance: this.coins });
  }

  canAfford(amount: Coins): boolean {
    return this.coins >= amount;
  }

  debit(amount: Coins): void {
    assertAmount(amount);
    if (!this.canAfford(amount)) {
      throw new DomainError('INSUFFICIENT_FUNDS', `Need ${amount}, have ${this.coins}`);
    }
    this.coins -= amount;
    this.record({ type: 'WalletDebited', amount, balance: this.coins });
  }

  toSnapshot(): WalletSnapshot {
    return { coins: this.coins };
  }

  static restore(snapshot: WalletSnapshot): Wallet {
    return new Wallet(snapshot.coins);
  }
}

export interface WalletSnapshot {
  readonly coins: Coins;
}

function assertAmount(amount: Coins, allowZero = false): void {
  if (!Number.isInteger(amount) || amount < 0 || (!allowZero && amount === 0)) {
    throw new DomainError('INVALID_ARGUMENT', `Invalid coin amount: ${amount}`);
  }
}
