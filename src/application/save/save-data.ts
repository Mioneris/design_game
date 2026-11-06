import type { CatalogSnapshot } from '../../domain/catalog';
import type { CleaningTaskSnapshot } from '../../domain/cleaning';
import type { DirtKind } from '../../domain/content';
import {
  clientId,
  orderId,
  paletteId,
  roomTypeId,
  slotId,
  styleId,
  variantId,
  zoneId,
  type PaletteId,
  type VariantId,
  type ZoneId,
} from '../../domain/ids';
import type { Order } from '../../domain/order';
import type { StyleMemory } from '../../domain/order-issuer';
import type { OrderSessionSnapshot } from '../../domain/order-session';
import type { RoomStateSnapshot } from '../../domain/room-state';
import type { StreetSnapshot } from '../../domain/street';
import type { WalletSnapshot } from '../../domain/wallet';
import { SUPPORTED_LANGUAGES, type Language } from '../i18n';
import type { Settings } from '../settings';
import type { TutorialSnapshot } from '../tutorial';

export const CURRENT_SAVE_VERSION = 9;

/**
 * Save format (T3). Any change to this shape needs a new version and a migration. v2: the order
 * carries `guestSeed` (generated clients, Ф5.0c). v3: the street remembers the look of each
 * finished room, the curtains its window shows in the hub (Ф7). v4: the tutorial remembers it was
 * passed (Ф8a). v5: the settings of the player, sound and language (Ф8b). v6: the active order
 * remembers which of its rooms is being played; the rooms before it are closed (Ф10.4). v7: the active
 * order keeps the gifts a rewarded ad opened and not yet chosen from, and the save the premium looks
 * shown lately (Ф11c). v8: the catalog keeps the world themes bought and the one shown (Ф11d). v9: each
 * room of the order wants its own style (`rooms[].wishStyleId`), and the generator remembers the
 * main styles of the latest orders and the boost of a style just bought (`styles`, Р7).
 */
export interface SaveData {
  readonly version: 9;
  readonly wallet: WalletSnapshot;
  readonly catalog: CatalogSnapshot;
  readonly street: StreetSnapshot;
  /** Orders finished so far; also the index of the next order handed out. */
  readonly ordersCompleted: number;
  readonly activeOrder: OrderSessionSnapshot | null;
  readonly tutorial: TutorialSnapshot;
  readonly settings: Settings;
  /** Premium looks offered lately, oldest first: the next gifts leave them out while others remain. */
  readonly premiumRecent: readonly VariantId[];
  /** What the order generator remembers: main styles of the latest orders, the boost of a purchase. */
  readonly styles: StyleMemory;
}

export class SaveFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SaveFormatError';
  }
}

type Json = Record<string, unknown>;

function record(value: unknown, path: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new SaveFormatError(`${path}: expected object`);
  }
  return value as Json;
}

function text(value: unknown, path: string): string {
  if (typeof value !== 'string') throw new SaveFormatError(`${path}: expected string`);
  return value;
}

function count(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new SaveFormatError(`${path}: expected non-negative integer`);
  }
  return value;
}

/** A place on the floor grid: cells of the dirt layout may lie between whole numbers. */
function coordinate(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new SaveFormatError(`${path}: expected non-negative number`);
  }
  return value;
}

function unit(value: unknown, path: string): number {
  if (typeof value !== 'number' || !(value >= 0 && value <= 1)) {
    throw new SaveFormatError(`${path}: expected number in [0, 1]`);
  }
  return value;
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new SaveFormatError(`${path}: expected array`);
  return value;
}

function texts<T>(value: unknown, path: string, brand: (raw: string) => T): T[] {
  return list(value, path).map((item, i) => brand(text(item, `${path}[${i}]`)));
}

const DIRT_KINDS: readonly DirtKind[] = ['trash', 'stain', 'furniture', 'wallpaper', 'floor'];

function parseTask(value: unknown, path: string): CleaningTaskSnapshot {
  const t = record(value, path);
  const kind = text(t['kind'], `${path}.kind`);
  if (!DIRT_KINDS.some((known) => known === kind)) {
    throw new SaveFormatError(`${path}.kind: ${kind}`);
  }
  if (typeof t['done'] !== 'boolean') throw new SaveFormatError(`${path}.done: expected boolean`);
  return {
    id: text(t['id'], `${path}.id`),
    kind: kind as DirtKind,
    u: coordinate(t['u'], `${path}.u`),
    v: coordinate(t['v'], `${path}.v`),
    completeAt: unit(t['completeAt'], `${path}.completeAt`),
    progress: unit(t['progress'], `${path}.progress`),
    done: t['done'],
  };
}

function parseRoom(value: unknown, path: string): RoomStateSnapshot {
  const r = record(value, path);
  return {
    slotId: slotId(text(r['slotId'], `${path}.slotId`)),
    tasks: list(r['tasks'], `${path}.tasks`).map((t, i) => parseTask(t, `${path}.tasks[${i}]`)),
    selections: list(r['selections'], `${path}.selections`).map((pair, i) => {
      const [zone, variant] = list(pair, `${path}.selections[${i}]`);
      return [
        zoneId(text(zone, `${path}.selections[${i}][0]`)),
        variantId(text(variant, `${path}.selections[${i}][1]`)),
      ] as readonly [ZoneId, VariantId];
    }),
  };
}

function parseOrder(value: unknown, path: string): Order {
  const o = record(value, path);
  const trial = o['trialStyleId'];
  return {
    id: orderId(text(o['id'], `${path}.id`)),
    clientId: clientId(text(o['clientId'], `${path}.clientId`)),
    guestSeed: o['guestSeed'] === null ? null : count(o['guestSeed'], `${path}.guestSeed`),
    rooms: list(o['rooms'], `${path}.rooms`).map((slot, i) => {
      const s = record(slot, `${path}.rooms[${i}]`);
      return {
        id: slotId(text(s['id'], `${path}.rooms[${i}].id`)),
        roomTypeId: roomTypeId(text(s['roomTypeId'], `${path}.rooms[${i}].roomTypeId`)),
        wishStyleId: styleId(text(s['wishStyleId'], `${path}.rooms[${i}].wishStyleId`)),
      };
    }),
    basePayout: count(o['basePayout'], `${path}.basePayout`),
    trialStyleId: trial === null ? null : styleId(text(trial, `${path}.trialStyleId`)),
    seed: count(o['seed'], `${path}.seed`),
  };
}

function parseStreet(street: Json): StreetSnapshot {
  const looks: Record<string, PaletteId> = {};
  for (const [slot, look] of Object.entries(record(street['looks'], 'save.street.looks'))) {
    looks[slot] = paletteId(text(look, `save.street.looks.${slot}`));
  }
  return {
    completedSlots: texts(street['completedSlots'], 'save.street.completedSlots', slotId),
    looks,
  };
}

function parseStyles(styles: Json): StyleMemory {
  const boost = styles['boost'];
  let parsed: StyleMemory['boost'] = null;
  if (boost !== null) {
    const b = record(boost, 'save.styles.boost');
    if (typeof b['guaranteed'] !== 'boolean') {
      throw new SaveFormatError('save.styles.boost.guaranteed: expected boolean');
    }
    parsed = {
      styleId: styleId(text(b['styleId'], 'save.styles.boost.styleId')),
      guaranteed: b['guaranteed'],
      left: count(b['left'], 'save.styles.boost.left'),
    };
  }
  return { history: texts(styles['history'], 'save.styles.history', styleId), boost: parsed };
}

function parseTutorial(tutorial: Json): TutorialSnapshot {
  if (typeof tutorial['done'] !== 'boolean') {
    throw new SaveFormatError('save.tutorial.done: expected boolean');
  }
  return { done: tutorial['done'] };
}

function parseSettings(settings: Json): Settings {
  if (typeof settings['sound'] !== 'boolean') {
    throw new SaveFormatError('save.settings.sound: expected boolean');
  }
  const language = settings['language'];
  if (language !== null && !SUPPORTED_LANGUAGES.some((supported) => supported === language)) {
    throw new SaveFormatError('save.settings.language: expected a supported language or null');
  }
  return { sound: settings['sound'], language: language as Language | null };
}

/** Validates data that already went through migrations; the cast is earned by the checks. */
export function parseSave(value: unknown): SaveData {
  const data = record(value, 'save');
  if (data['version'] !== CURRENT_SAVE_VERSION) {
    throw new SaveFormatError(`save.version: expected ${CURRENT_SAVE_VERSION}`);
  }
  const catalog = record(data['catalog'], 'save.catalog');
  const active = data['activeOrder'];
  let activeOrder: OrderSessionSnapshot | null = null;
  if (active !== null && active !== undefined) {
    const a = record(active, 'save.activeOrder');
    const rooms = list(a['rooms'], 'save.activeOrder.rooms').map((r, i) =>
      parseRoom(r, `save.activeOrder.rooms[${i}]`),
    );
    const activeRoomIndex = count(a['activeRoomIndex'], 'save.activeOrder.activeRoomIndex');
    if (activeRoomIndex >= rooms.length) {
      throw new SaveFormatError('save.activeOrder.activeRoomIndex: outside the rooms');
    }
    activeOrder = {
      order: parseOrder(a['order'], 'save.activeOrder.order'),
      rooms,
      premiumGrants: texts(a['premiumGrants'], 'save.activeOrder.premiumGrants', variantId),
      giftOffers: list(a['giftOffers'], 'save.activeOrder.giftOffers').map((g, i) => {
        const path = `save.activeOrder.giftOffers[${i}]`;
        const gift = record(g, path);
        return {
          slotId: slotId(text(gift['slotId'], `${path}.slotId`)),
          zoneId: zoneId(text(gift['zoneId'], `${path}.zoneId`)),
          options: texts(gift['options'], `${path}.options`, variantId),
        };
      }),
      activeRoomIndex,
    };
  }
  return {
    version: CURRENT_SAVE_VERSION,
    wallet: { coins: count(record(data['wallet'], 'save.wallet')['coins'], 'save.wallet.coins') },
    catalog: {
      unlockedStyles: texts(catalog['unlockedStyles'], 'save.catalog.unlockedStyles', styleId),
      unlockedVariants: texts(
        catalog['unlockedVariants'],
        'save.catalog.unlockedVariants',
        variantId,
      ),
      usedTrials: texts(catalog['usedTrials'], 'save.catalog.usedTrials', styleId),
      unlockedThemes: texts(catalog['unlockedThemes'], 'save.catalog.unlockedThemes', (raw) => raw),
      theme: text(catalog['theme'], 'save.catalog.theme'),
    },
    street: parseStreet(record(data['street'], 'save.street')),
    ordersCompleted: count(data['ordersCompleted'], 'save.ordersCompleted'),
    activeOrder,
    tutorial: parseTutorial(record(data['tutorial'], 'save.tutorial')),
    settings: parseSettings(record(data['settings'], 'save.settings')),
    premiumRecent: texts(data['premiumRecent'], 'save.premiumRecent', variantId),
    styles: parseStyles(record(data['styles'], 'save.styles')),
  };
}
