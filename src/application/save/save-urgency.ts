import type { GameEvent } from '../game-events';

/**
 * Events after which the save is written at once, not batched (Р5-fix): an order or a room is
 * finished, something is bought, the theme is changed, a rewarded ad paid out. Everything else
 * (a chosen variant, sound, cleaning steps) can wait for the store's interval.
 */
const KEY_MOMENTS: ReadonlySet<GameEvent['type']> = new Set<GameEvent['type']>([
  'OrderFinished',
  'RoomSlotCompleted',
  'RoomClosed',
  'HouseCompleted',
  'HouseOpened',
  'StreetCompleted',
  'StylePurchased',
  'VariantPurchased',
  'ThemePurchased',
  'ThemeSelected',
  'PremiumGranted',
  'RoomAutoCleaned',
]);

export const isKeyMoment = (event: GameEvent): boolean => KEY_MOMENTS.has(event.type);
