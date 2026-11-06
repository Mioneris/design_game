import { SaveFormatError } from './save-data';

type Json = Record<string, unknown>;

/** Lifts a save from version N to N + 1. Pure: returns a new object, never mutates the input. */
export type Migration = (data: Json) => Json;

/**
 * Migration chain (T3), keyed by the version it starts from. Every entry needs a test in
 * tests/save.test.ts.
 */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {
  // v1 -> v2: orders gained `guestSeed`; every order saved so far belongs to a named client.
  1: (data) => {
    const active = data['activeOrder'];
    if (typeof active !== 'object' || active === null || Array.isArray(active)) return data;
    const { order } = active as Json;
    if (typeof order !== 'object' || order === null || Array.isArray(order)) return data;
    return { ...data, activeOrder: { ...active, order: { ...order, guestSeed: null } } };
  },
  // v2 -> v3: the street gained `looks`; rooms finished so far show the plain finished window.
  2: (data) => {
    const street = data['street'];
    if (typeof street !== 'object' || street === null || Array.isArray(street)) return data;
    return { ...data, street: { ...street, looks: {} } };
  },
  // v3 -> v4: the tutorial passed flag; a player who has finished an order is past it.
  3: (data) => {
    const completed = data['ordersCompleted'];
    return { ...data, tutorial: { done: typeof completed === 'number' && completed > 0 } };
  },
  // v4 -> v5: the settings of the player; sound on and the language left to the platform.
  4: (data) => ({ ...data, settings: { sound: true, language: null } }),
  // v5 -> v6: an order goes room by room; the order saved so far was played in its first room.
  5: (data) => {
    const active = data['activeOrder'];
    if (typeof active !== 'object' || active === null || Array.isArray(active)) return data;
    return { ...data, activeOrder: { ...active, activeRoomIndex: 0 } };
  },
  // v6 -> v7: gifts of the rewarded ad. No gift is open and no premium look was shown lately.
  6: (data) => {
    const active = data['activeOrder'];
    const next = { ...data, premiumRecent: [] };
    if (typeof active !== 'object' || active === null || Array.isArray(active)) return next;
    return { ...next, activeOrder: { ...active, giftOffers: [] } };
  },
  // v7 -> v8: world themes. Nothing is bought and the hub is shown in the free day theme.
  7: (data) => {
    const catalog = data['catalog'];
    if (typeof catalog !== 'object' || catalog === null || Array.isArray(catalog)) return data;
    return { ...data, catalog: { ...catalog, unlockedThemes: [], theme: 'day' } };
  },
  // v8 -> v9: each room of the order wants its own style; the order saved so far wanted its one
  // style in every room. The generator remembers nothing yet: no history, no boost (Р7).
  8: (data) => {
    const next: Json = { ...data, styles: { history: [], boost: null } };
    const active = data['activeOrder'];
    if (typeof active !== 'object' || active === null || Array.isArray(active)) return next;
    const { order } = active as Json;
    if (typeof order !== 'object' || order === null || Array.isArray(order)) return next;
    const { wishStyleId, ...rest } = order as Json;
    const rooms = (rest['rooms'] as unknown[] | undefined)?.map((room) =>
      typeof room === 'object' && room !== null ? { ...room, wishStyleId } : room,
    );
    return { ...next, activeOrder: { ...active, order: { ...rest, rooms } } };
  },
};

export class SaveVersionError extends SaveFormatError {
  constructor(
    message: string,
    readonly version: number,
  ) {
    super(message);
    this.name = 'SaveVersionError';
  }
}

export function migrate(
  data: Json,
  target: number,
  chain: Readonly<Record<number, Migration>> = MIGRATIONS,
): Json {
  const version = data['version'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new SaveFormatError('save.version: expected a positive integer');
  }
  if (version > target) {
    throw new SaveVersionError(
      `Save version ${version} is newer than supported ${target}`,
      version,
    );
  }
  let current = data;
  for (let v = version; v < target; v++) {
    const step = chain[v];
    if (!step) throw new SaveVersionError(`No migration from version ${v}`, v);
    current = { ...step(current), version: v + 1 };
  }
  return current;
}
