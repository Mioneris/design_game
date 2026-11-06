import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MIGRATIONS,
  migrate,
  SaveVersionError,
  type Migration,
} from '../src/application/save/migrations';
import {
  CURRENT_SAVE_VERSION,
  parseSave,
  SaveFormatError,
} from '../src/application/save/save-data';
import { SaveService } from '../src/application/save/save-service';
import { MemorySaveStore } from './helpers/content';

// Fixture is mutated by path to build broken saves.
type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const Json1 = (v: Record<string, unknown>): Json => v;

/** A save as v1 wrote it; the file is frozen, it is what a player's device may still hold. */
const fixtureV1 = (): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL('./fixtures/save-v1.json', import.meta.url), 'utf8'));

/** The same save as v2 wrote it (frozen too): the street has no looks yet. */
const fixtureV2 = (): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL('./fixtures/save-v2.json', import.meta.url), 'utf8'));

/** The same save as v3 wrote it (frozen too): no tutorial flag yet. */
const fixtureV3 = (): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL('./fixtures/save-v3.json', import.meta.url), 'utf8'));

/** The same save as v4 wrote it (frozen too): no settings yet. */
const fixtureV4 = (): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL('./fixtures/save-v4.json', import.meta.url), 'utf8'));

/** The same save as v5 wrote it (frozen too): the active order has no active room yet. */
const fixtureV5 = (): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL('./fixtures/save-v5.json', import.meta.url), 'utf8'));

/** The same save in the current format. */
const fixture = (): Record<string, unknown> => migrate(fixtureV1(), CURRENT_SAVE_VERSION);

describe('migration chain (T3)', () => {
  it('every version below the current one has a migration', () => {
    for (let v = 1; v < CURRENT_SAVE_VERSION; v++) expect(MIGRATIONS[v]).toBeTypeOf('function');
  });

  describe('v1 -> v2 (orders gained guestSeed)', () => {
    it("marks the active order as a named client's and keeps everything else", () => {
      const v1 = fixtureV1();
      const v2 = migrate(v1, 2) as Json;
      expect(v2['version']).toBe(2);
      expect(v2['activeOrder'].order).toEqual({ ...Json1(v1).activeOrder.order, guestSeed: null });
      expect({ ...v2, version: 1, activeOrder: null }).toEqual({ ...v1, activeOrder: null });
      expect(v2['activeOrder'].rooms).toEqual(Json1(v1).activeOrder.rooms);
    });

    it('does not mutate the v1 data and passes a save without an active order', () => {
      const v1 = fixtureV1();
      migrate(v1, 2);
      expect(v1).toEqual(fixtureV1());
      expect(migrate({ ...v1, activeOrder: null }, 2)).toEqual({
        ...v1,
        activeOrder: null,
        version: 2,
      });
    });

    it('yields a save the current parser accepts once it is lifted to the current version', () => {
      expect(parseSave(fixture()).activeOrder?.order.guestSeed).toBeNull();
    });
  });

  describe('v2 -> v3 (the street gained looks)', () => {
    it('adds an empty `looks` next to the finished slots and changes nothing else', () => {
      const v2 = fixtureV2();
      const v3 = migrate(v2, 3) as Json;
      expect(v3['version']).toBe(3);
      expect(v3['street']).toEqual({ ...Json1(v2).street, looks: {} });
      expect({ ...v3, version: 2, street: Json1(v2).street }).toEqual(v2);
    });

    it('does not mutate the v2 data and passes a save without a street on to the parser', () => {
      const v2 = fixtureV2();
      migrate(v2, 3);
      expect(v2).toEqual(fixtureV2());
      expect(migrate({ version: 2 }, 3)).toEqual({ version: 3 });
    });

    it('v1 reaches v3 through both steps', () => {
      expect(migrate(fixtureV1(), 3)).toEqual(migrate(fixtureV2(), 3));
      expect(parseSave(migrate(fixtureV2(), CURRENT_SAVE_VERSION)).street.looks).toEqual({});
    });
  });

  describe('v3 -> v4 (the tutorial flag)', () => {
    it('counts a player with finished orders as past the tutorial and changes nothing else', () => {
      const v3 = fixtureV3();
      const v4 = migrate(v3, 4) as Json;
      expect(v4['version']).toBe(4);
      expect(v4['tutorial']).toEqual({ done: true });
      expect({ ...v4, tutorial: undefined, version: 3 }).toEqual({ ...v3, tutorial: undefined });
    });

    it('keeps the tutorial on for a player who has not finished an order', () => {
      expect((migrate({ ...fixtureV3(), ordersCompleted: 0 }, 4) as Json)['tutorial']).toEqual({
        done: false,
      });
    });

    it('does not mutate the v3 data; v1 and v2 reach v4 through every step', () => {
      const v3 = fixtureV3();
      migrate(v3, 4);
      expect(v3).toEqual(fixtureV3());
      expect(migrate(fixtureV1(), 4)).toEqual(migrate(v3, 4));
      expect(migrate(fixtureV2(), 4)).toEqual(migrate(v3, 4));
    });
  });

  it('leaves current-version data untouched', () => {
    const data = fixture();
    expect(migrate(data, CURRENT_SAVE_VERSION)).toEqual(data);
  });

  // Synthetic chain: proves the runner; real migrations get their own tests when v2 appears.
  const chain: Record<number, Migration> = {
    1: (d) => ({ ...d, coins: d['coins'] }), // v1 -> v2: copy
    2: (d) => ({ ...d, gold: d['coins'], coins: undefined }), // v2 -> v3: rename
  };

  it('applies steps in order and stamps the version after each', () => {
    const out = migrate({ version: 1, coins: 5 }, 3, chain);
    expect(out).toMatchObject({ version: 3, gold: 5 });
  });

  it('does not mutate the input', () => {
    const input = { version: 1, coins: 5 };
    migrate(input, 3, chain);
    expect(input).toEqual({ version: 1, coins: 5 });
  });

  it('refuses a save from a newer build', () => {
    expect(() => migrate({ version: 4 }, 3, chain)).toThrow(SaveVersionError);
  });

  it('fails loudly on a gap in the chain', () => {
    expect(() => migrate({ version: 1 }, 3, { 2: chain[2]! })).toThrowError(/from version 1/);
  });

  it.each([{}, { version: 0 }, { version: 1.5 }, { version: '1' }])(
    'rejects bad version %j',
    (data) => {
      expect(() => migrate(data, 1)).toThrow(SaveFormatError);
    },
  );
});

describe('v4 -> v5 (the settings of the player)', () => {
  it('starts with sound on and the language left to the platform, and changes nothing else', () => {
    const v4 = fixtureV4();
    const v5 = migrate(v4, 5) as Json;
    expect(v5['version']).toBe(5);
    expect(v5['settings']).toEqual({ sound: true, language: null });
    expect({ ...v5, settings: undefined, version: 4 }).toEqual({ ...v4, settings: undefined });
  });

  it('does not mutate the v4 data; every older save reaches v5 through every step', () => {
    const v4 = fixtureV4();
    migrate(v4, 5);
    expect(v4).toEqual(fixtureV4());
    expect(migrate(fixtureV1(), 5)).toEqual(migrate(v4, 5));
    expect(migrate(fixtureV3(), 5)).toEqual(migrate(v4, 5));
  });
});

describe('v5 -> v6 (an order goes room by room)', () => {
  it('puts the order in its first room, the room it was played in, and changes nothing else', () => {
    const v5 = fixtureV5();
    const v6 = migrate(v5, 6) as Json;
    expect(v6['version']).toBe(6);
    expect(v6['activeOrder'].activeRoomIndex).toBe(0);
    expect({
      ...v6,
      version: 5,
      activeOrder: { ...v6['activeOrder'], activeRoomIndex: undefined },
    }).toEqual({ ...v5, activeOrder: { ...Json1(v5).activeOrder, activeRoomIndex: undefined } });
  });

  it('passes a save without an active order and does not mutate its input', () => {
    const v5 = fixtureV5();
    migrate(v5, 6);
    expect(v5).toEqual(fixtureV5());
    expect(migrate({ ...v5, activeOrder: null }, 6)).toEqual({
      ...v5,
      activeOrder: null,
      version: 6,
    });
  });

  it('every older save reaches v6 through every step', () => {
    const v6 = migrate(fixtureV5(), 6);
    for (const old of [fixtureV1(), fixtureV2(), fixtureV3(), fixtureV4()]) {
      expect(migrate(old, 6)).toEqual(v6);
    }
  });

  it('is accepted by the parser and plays on in the first room', () => {
    const parsed = parseSave(migrate(fixtureV5(), CURRENT_SAVE_VERSION));
    expect(parsed.activeOrder?.activeRoomIndex).toBe(0);
  });
});

const fixtureV6 = (): Json => migrate(fixtureV5(), 6);

describe('v6 -> v7 (the gifts of the rewarded ad)', () => {
  it('opens no gift and remembers no premium look, and changes nothing else', () => {
    const v6 = fixtureV6();
    const v7 = migrate(v6, 7) as Json;
    expect(v7['version']).toBe(7);
    expect(v7['premiumRecent']).toEqual([]);
    expect(v7['activeOrder'].giftOffers).toEqual([]);
    expect({
      ...v7,
      version: 6,
      premiumRecent: undefined,
      activeOrder: { ...v7['activeOrder'], giftOffers: undefined },
    }).toEqual({
      ...v6,
      premiumRecent: undefined,
      activeOrder: { ...v6['activeOrder'], giftOffers: undefined },
    });
  });

  it('passes a save without an active order and does not mutate its input', () => {
    const v6 = fixtureV6();
    migrate(v6, 7);
    expect(v6).toEqual(fixtureV6());
    const idle = migrate({ ...v6, activeOrder: null }, 7) as Json;
    expect(idle['activeOrder']).toBeNull();
    expect(idle['premiumRecent']).toEqual([]);
  });

  it('every older save reaches v7 through every step and the parser accepts it', () => {
    const v7 = migrate(fixtureV6(), 7);
    for (const old of [fixtureV1(), fixtureV2(), fixtureV3(), fixtureV4(), fixtureV5()]) {
      expect(migrate(old, 7)).toEqual(v7);
    }
    expect(parseSave(migrate(v7, CURRENT_SAVE_VERSION)).activeOrder?.giftOffers).toEqual([]);
  });

  it('keeps a gift that waits for its choice and the looks shown lately', () => {
    const data = fixture() as Json;
    data['activeOrder'].giftOffers = [
      { slotId: 'house_01/living', zoneId: 'sofa', options: ['x', 'y'] },
    ];
    data['premiumRecent'] = ['x', 'y'];
    const parsed = parseSave(data);
    expect(parsed.activeOrder?.giftOffers).toEqual([
      { slotId: 'house_01/living', zoneId: 'sofa', options: ['x', 'y'] },
    ]);
    expect(parsed.premiumRecent).toEqual(['x', 'y']);
  });
});

describe('parseSave', () => {
  it('accepts the migrated v1 fixture as is', () => {
    const parsed = parseSave(fixture());
    expect(parsed.wallet.coins).toBe(340);
    expect(parsed.activeOrder?.rooms[0]?.tasks).toHaveLength(2);
    expect(JSON.parse(JSON.stringify(parsed))).toEqual(fixture());
  });

  it('keeps the tutorial flag', () => {
    expect(parseSave(fixture()).tutorial).toEqual({ done: true });
    const data = fixture() as Json;
    data['tutorial'].done = false;
    expect(parseSave(data).tutorial).toEqual({ done: false });
  });

  it('keeps the settings', () => {
    expect(parseSave(fixture()).settings).toEqual({ sound: true, language: null });
    const data = fixture() as Json;
    data['settings'] = { sound: false, language: 'ru' };
    expect(parseSave(data).settings).toEqual({ sound: false, language: 'ru' });
  });

  it('keeps the looks of the finished rooms', () => {
    const data = fixture() as Json;
    data['street'].looks = { 'house_01/living': 'boho' };
    expect(parseSave(data).street).toEqual({
      completedSlots: ['house_01/living', 'house_02/living'],
      looks: { 'house_01/living': 'boho' },
    });
  });

  it('keeps the seed of a generated client', () => {
    const data = fixture() as Json;
    data['activeOrder'].order.clientId = 'guest_7';
    data['activeOrder'].order.guestSeed = 123456;
    expect(parseSave(data).activeOrder?.order).toMatchObject({
      clientId: 'guest_7',
      guestSeed: 123456,
    });
  });

  it('keeps the cells of the dirt where they lie between whole numbers', () => {
    const data = fixture() as Json;
    data['activeOrder'].rooms[0].tasks[0].u = 1.8;
    data['activeOrder'].rooms[0].tasks[0].v = 2.3;
    const task = parseSave(data).activeOrder?.rooms[0]?.tasks[0];
    expect(task).toMatchObject({ u: 1.8, v: 2.3 });
  });

  it('keeps the active room and every kind of cleaning task', () => {
    const data = fixture() as Json;
    const [first] = data['activeOrder'].rooms;
    data['activeOrder'].rooms.push({ ...first, slotId: 'house_03/kitchen' });
    data['activeOrder'].activeRoomIndex = 1;
    for (const [i, kind] of ['furniture', 'wallpaper', 'floor'].entries()) {
      data['activeOrder'].rooms[0].tasks[i % 2] = {
        ...data['activeOrder'].rooms[0].tasks[0],
        id: `${kind}:x`,
        kind,
      };
      expect(parseSave(data).activeOrder?.rooms[0]?.tasks[i % 2]?.kind).toBe(kind);
    }
    expect(parseSave(data).activeOrder?.activeRoomIndex).toBe(1);
  });

  it('accepts a save without an active order', () => {
    expect(parseSave({ ...fixture(), activeOrder: null }).activeOrder).toBeNull();
  });

  const broken: [string, (d: Json) => void][] = [
    ['negative coins', (d) => (d['wallet'].coins = -1)],
    ['fractional coins', (d) => (d['wallet'].coins = 1.5)],
    ['missing catalog list', (d) => delete d['catalog'].usedTrials],
    ['non-string style id', (d) => (d['catalog'].unlockedStyles = [1])],
    ['bad task kind', (d) => (d['activeOrder'].rooms[0].tasks[0].kind = 'dust')],
    ['negative cell', (d) => (d['activeOrder'].rooms[0].tasks[0].u = -1)],
    ['cell that is not a number', (d) => (d['activeOrder'].rooms[0].tasks[0].v = 'x')],
    ['progress above 1', (d) => (d['activeOrder'].rooms[0].tasks[0].progress = 2)],
    ['selection not a pair', (d) => (d['activeOrder'].rooms[0].selections = [['z1']])],
    ['missing street', (d) => delete d['street']],
    ['street without looks', (d) => delete d['street'].looks],
    ['look that is not a text', (d) => (d['street'].looks = { 'house_01/living': 3 })],
    ['order without guestSeed', (d) => delete d['activeOrder'].order.guestSeed],
    ['negative guestSeed', (d) => (d['activeOrder'].order.guestSeed = -1)],
    ['missing tutorial', (d) => delete d['tutorial']],
    ['missing gifts', (d) => delete d['activeOrder'].giftOffers],
    ['gift without looks', (d) => (d['activeOrder'].giftOffers = [{ slotId: 'a', zoneId: 'b' }])],
    ['missing recent looks', (d) => delete d['premiumRecent']],
    ['tutorial flag that is not a boolean', (d) => (d['tutorial'].done = 1)],
    ['missing settings', (d) => delete d['settings']],
    ['sound that is not a boolean', (d) => (d['settings'].sound = 'on')],
    ['language the game has not', (d) => (d['settings'].language = 'de')],
    ['language missing', (d) => delete d['settings'].language],
    ['active room missing', (d) => delete d['activeOrder'].activeRoomIndex],
    ['active room negative', (d) => (d['activeOrder'].activeRoomIndex = -1)],
    ['active room fractional', (d) => (d['activeOrder'].activeRoomIndex = 0.5)],
    ['active room outside the rooms', (d) => (d['activeOrder'].activeRoomIndex = 1)],
    ['order counter negative', (d) => (d['ordersCompleted'] = -3)],
  ];
  it.each(broken)('rejects %s', (_name, mutate) => {
    const data = fixture() as Json;
    mutate(data);
    expect(() => parseSave(data)).toThrow(SaveFormatError);
  });
});

describe('SaveService over the SaveStore port', () => {
  it('reports an empty store', async () => {
    expect(await new SaveService(new MemorySaveStore()).load()).toEqual({ kind: 'none' });
  });

  it('round-trips a save through the store', async () => {
    const store = new MemorySaveStore();
    const service = new SaveService(store);
    const data = parseSave(fixture());
    await service.save(data);
    expect(JSON.parse(store.raw!)).toEqual(fixture());
    expect(await service.load()).toEqual({ kind: 'loaded', data });
  });

  it.each([
    ['not JSON', '{oops'],
    ['not an object', '[1]'],
    ['newer version', JSON.stringify({ ...fixture(), version: 99 })],
    ['wrong shape', JSON.stringify({ version: 1 })],
    ['wrong shape, previous version', JSON.stringify({ version: 2 })],
    ['wrong shape, current version', JSON.stringify({ version: 3 })],
  ])('discards %s instead of throwing', async (_name, raw) => {
    const outcome = await new SaveService(new MemorySaveStore(raw)).load();
    expect(outcome.kind).toBe('discarded');
  });

  it('lets store failures through: the caller decides what to do', async () => {
    const store = new MemorySaveStore();
    store.load = () => Promise.reject(new Error('storage blocked'));
    await expect(new SaveService(store).load()).rejects.toThrow('storage blocked');
  });

  it('clear empties the store', async () => {
    const store = new MemorySaveStore('{}');
    await new SaveService(store).clear();
    expect(store.raw).toBeNull();
  });
});

describe('v7 -> v8 (world themes)', () => {
  const fixtureV7 = (): Json => migrate(fixtureV6(), 7);

  it('buys nothing and shows the day, and changes nothing else', () => {
    const v7 = fixtureV7();
    const v8 = migrate(v7, 8) as Json;
    expect(v8['version']).toBe(8);
    expect(v8['catalog'].unlockedThemes).toEqual([]);
    expect(v8['catalog'].theme).toBe('day');
    expect({
      ...v8,
      version: 7,
      catalog: { ...v8['catalog'], unlockedThemes: undefined, theme: undefined },
    }).toEqual({
      ...v7,
      catalog: { ...v7['catalog'], unlockedThemes: undefined, theme: undefined },
    });
  });

  it('does not mutate its input and passes a save without a catalog', () => {
    const v7 = fixtureV7();
    migrate(v7, 8);
    expect(v7).toEqual(fixtureV7());
    expect(migrate({ version: 7 }, 8)).toEqual({ version: 8 });
  });

  it('every older save reaches v8 through every step', () => {
    const v8 = migrate(fixtureV7(), 8);
    for (const old of [
      fixtureV1(),
      fixtureV2(),
      fixtureV3(),
      fixtureV4(),
      fixtureV5(),
      fixtureV6(),
    ]) {
      expect(migrate(old, 8)).toEqual(v8);
    }
    const parsed = parseSave(migrate(v8, CURRENT_SAVE_VERSION));
    expect(parsed.catalog.unlockedThemes).toEqual([]);
    expect(parsed.catalog.theme).toBe('day');
  });

  it('keeps bought themes and the chosen one', () => {
    const data = fixture() as Json;
    data['catalog'].unlockedThemes = ['night'];
    data['catalog'].theme = 'night';
    const parsed = parseSave(data);
    expect(parsed.catalog.unlockedThemes).toEqual(['night']);
    expect(parsed.catalog.theme).toBe('night');
  });
});

describe('v8 -> v9 (each room wants its own style; the memory of styles, Р7)', () => {
  const fixtureV8 = (): Json =>
    JSON.parse(readFileSync(new URL('./fixtures/save-v8.json', import.meta.url), 'utf8'));

  it('gives every room of the order the style of the order, and remembers nothing yet', () => {
    const v8 = fixtureV8();
    const v9 = migrate(v8, 9) as Json;
    expect(v9['version']).toBe(9);
    expect(v9['styles']).toEqual({ history: [], boost: null });
    expect(v9['activeOrder'].order.wishStyleId).toBeUndefined();
    expect(v9['activeOrder'].order.rooms).toEqual(
      v8['activeOrder'].order.rooms.map((r: Json) => ({ ...r, wishStyleId: 'boho' })),
    );
    const order = { ...v8['activeOrder'].order };
    delete order.wishStyleId;
    expect({ ...v9, version: 8, styles: undefined }).toEqual({
      ...v8,
      styles: undefined,
      activeOrder: {
        ...v8['activeOrder'],
        order: { ...order, rooms: v9['activeOrder'].order.rooms },
      },
    });
  });

  it('does not mutate its input and passes a save without an active order', () => {
    const v8 = fixtureV8();
    migrate(v8, 9);
    expect(v8).toEqual(fixtureV8());
    const idle = migrate({ ...fixtureV8(), activeOrder: null }, 9) as Json;
    expect(idle['activeOrder']).toBeNull();
    expect(idle['styles']).toEqual({ history: [], boost: null });
  });

  it('every older save reaches v9 through every step and the parser accepts it', () => {
    const v9 = migrate(fixtureV8(), 9);
    for (const old of [fixtureV1(), fixtureV2(), fixtureV3(), fixtureV4(), fixtureV5()]) {
      expect(migrate(old, 9)).toEqual(v9);
    }
    const parsed = parseSave(v9);
    expect(parsed.activeOrder?.order.rooms.map((r) => r.wishStyleId)).toEqual(['boho']);
    expect(parsed.styles).toEqual({ history: [], boost: null });
  });

  it('keeps the history and the boost of a purchase', () => {
    const data = fixture() as Json;
    data['styles'] = {
      history: ['scandi', 'loft'],
      boost: { styleId: 'loft', guaranteed: false, left: 2 },
    };
    expect(parseSave(data).styles).toEqual(data['styles']);
  });

  it.each([
    ['styles missing', (d: Json) => delete d['styles']],
    ['a history that is not a list', (d: Json) => (d['styles'] = { history: 'a', boost: null })],
    [
      'a boost without its flag',
      (d: Json) => (d['styles'] = { history: [], boost: { styleId: 'loft', left: 1 } }),
    ],
    [
      'a room of the order without its style',
      (d: Json) => delete d['activeOrder'].order.rooms[0].wishStyleId,
    ],
  ])('rejects %s', (_label, breakIt) => {
    const data = fixture() as Json;
    breakIt(data);
    expect(() => parseSave(data)).toThrow(SaveFormatError);
  });
});
