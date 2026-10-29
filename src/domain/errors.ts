export type DomainErrorCode =
  | 'INVALID_ARGUMENT'
  | 'UNKNOWN_REF'
  | 'INSUFFICIENT_FUNDS'
  | 'ALREADY_UNLOCKED'
  | 'NOT_FOR_SALE'
  | 'ROOM_NOT_CLEANED'
  | 'ROOM_LOCKED'
  | 'VARIANT_LOCKED'
  | 'THEME_LOCKED'
  | 'VARIANT_MISPLACED'
  | 'ORDER_NOT_READY'
  | 'ORDER_FINISHED'
  | 'HOUSE_NOT_OPEN'
  | 'REWARD_UNAVAILABLE';

export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
