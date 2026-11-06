import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/game-session';
import { loadGameContent } from '../src/content';
import { validateContent } from '../tools/validate-content.mjs';
import { MemorySaveStore, V } from './helpers/content';

// Content JSON is edited by path in these tests, so it is typed loosely on purpose.
type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Edit = (json: Json) => void;

describe('real content (src/content)', () => {
  it('passes tools/validate-content', () => {
    expect(validateContent().errors).toEqual([]);
  });

  it('the economy file marks every balance number as TODO(gate)', () => {
    const economy = readFileSync(new URL('../src/content/economy.json', import.meta.url), 'utf8');
    expect(economy.match(/TODO\(gate\)/g)?.length).toBeGreaterThanOrEqual(5);
  });

  it('the prices of the slice gate stand in economy.json, without TODO(gate)', () => {
    const { economy } = loadGameContent();
    expect(economy.catalog.stylePrices).toEqual({ loft: 600, boho: 1200 });
    expect(economy.catalog.variantPrice).toBe(60);
    expect(economy.rewarded.payoutMultiplier).toBe(2);
    expect(economy.scoring.premium).toBe(1.25);
    const raw = JSON.parse(
      readFileSync(new URL('../src/content/economy.json', import.meta.url), 'utf8'),
    ) as Json;
    for (const section of ['catalog', 'scoring', 'rewarded']) {
      expect(raw[section].todo, section).toBeUndefined();
    }
  });

  it('a style costs less than the sum of its variants (the bundle discount)', () => {
    const { economy, variants } = loadGameContent();
    for (const [style, price] of Object.entries(economy.catalog.stylePrices)) {
      const own = [...variants.values()].filter(
        (v) => v.styleId === style && v.tier === 'standard',
      );
      expect(price).toBeLessThan(own.length * economy.catalog.variantPrice);
    }
  });

  it('standard variants use their style palette, premium looks the four premium palettes', () => {
    const variants = [...loadGameContent().variants.values()];
    for (const v of variants) {
      if (v.tier === 'standard') expect(v.palette).toBe(v.styleId);
      else expect(v.palette).toMatch(/^premium-/);
    }
    expect(new Set(variants.filter((v) => v.tier === 'premium').map((v) => v.palette))).toEqual(
      new Set(['premium-gold', 'premium-emerald', 'premium-rose', 'premium-midnight']),
    );
  });

  it('every client has a second style of their own', () => {
    for (const client of loadGameContent().clients.values()) {
      expect(client.secondaryStyleId).not.toBe(client.favoriteStyleId);
    }
  });

  it('every room has 7 zones; per zone 3 standard variants and 3 x 2 x 4 premium looks', () => {
    const content = loadGameContent();
    expect([...content.roomTypes.keys()]).toEqual(['living', 'kitchen', 'bedroom', 'bathroom']);
    for (const room of content.roomTypes.values()) expect(room.zones, room.id).toHaveLength(7);
    const variants = [...content.variants.values()];
    expect(variants.filter((v) => v.tier === 'standard')).toHaveLength(4 * 7 * 3);
    expect(variants.filter((v) => v.tier === 'premium')).toHaveLength(4 * 7 * 3 * 8);
  });

  it('every hand-written order can be played to 3 stars', async () => {
    const content = loadGameContent();
    const game = await GameSession.create({ content, store: new MemorySaveStore() });
    for (const manual of content.manualOrders) {
      const order = game.startOrder()!;
      expect(order.id).toBe(manual.id);
      const session = game.activeOrder!;
      for (const task of session.rooms[0]!.tasks)
        game.reportCleaning(session.rooms[0]!.slotId, task.id, 1);
      for (const zone of session.rooms[0]!.roomType.zones) {
        game.selectVariant(
          session.rooms[0]!.slotId,
          V(`${session.rooms[0]!.roomType.id}/${zone.id}_${manual.wishStyleId}`),
        );
      }
      expect(game.finishOrder().stars).toBe(3);
    }
  });

  it('plays 20 generated orders in a row without stalling', async () => {
    const content = loadGameContent();
    const game = await GameSession.create({ content, store: new MemorySaveStore() });
    for (let i = 0; i < 20; i++) {
      const order = game.startOrder();
      expect(order, `order ${i}`).not.toBeNull();
      const session = game.activeOrder!;
      for (const room of session.rooms) {
        for (const task of room.tasks) game.reportCleaning(room.slotId, task.id, 1);
        for (const zone of room.roomType.zones)
          game.selectVariant(room.slotId, V(`${room.roomType.id}/${zone.id}_scandi`));
        if (!session.isOnLastRoom) game.finishRoom();
      }
      expect(game.finishOrder().payout).toBeGreaterThan(0);
    }
  });
});

describe('tools/validate-content catches broken content', () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

  function broken(file: string, edit: Edit): string[] {
    const dir = mkdtempSync(join(tmpdir(), 'content-'));
    dirs.push(dir);
    cpSync(new URL('../src/content', import.meta.url), dir, { recursive: true });
    const path = join(dir, file);
    const json = JSON.parse(readFileSync(path, 'utf8'));
    edit(json);
    writeFileSync(path, JSON.stringify(json));
    return validateContent(dir).errors;
  }

  const cases: [string, string, Edit, RegExp][] = [
    [
      'a zone without a placing sound',
      'sounds.json',
      (j: Json) => delete j.placeByZone.sofa,
      /no sound for zone "sofa"/,
    ],
    [
      'a placing sound that is not in the bank',
      'sounds.json',
      (j: Json) => (j.placeByZone.sofa = 'place.nope'),
      /no sound "place.nope"/,
    ],
    [
      'a take whose two files are different recordings',
      'sounds.json',
      (j: Json) => (j.sounds.tap.variants[0][1] = 'audio/generated/ping.m4a'),
      /a take is \[x\.ogg, x\.m4a\]/,
    ],
    [
      'a take without a source file',
      'sounds.json',
      (j: Json) =>
        (j.sounds.tap.variants = [['audio/generated/none.ogg', 'audio/generated/none.m4a']]),
      /no source/,
    ],
    [
      'a looping sound with several takes',
      'sounds.json',
      (j: Json) => j.sounds.scrub.variants.push(j.sounds.scrub.variants[0]),
      /looping sound has exactly one take/,
    ],
    [
      'a loop length on a sound that does not loop',
      'sounds.json',
      (j: Json) => (j.sounds.tap.loopSeconds = 2),
      /loopSeconds is for a looping sound/,
    ],
    ['a bus that does not exist', 'sounds.json', (j: Json) => (j.sounds.tap.bus = 'voice'), /bus/],
    [
      'a dirt spot under old furniture',
      'rooms.json',
      (j: Json) => {
        const kitchen = j.find((r: Json) => r.id === 'kitchen');
        kitchen.dirtSpots[0].u = 3.2;
        kitchen.dirtSpots[0].v = 3.0; // inside the footprint of old-table
      },
      /lies under old-table/,
    ],
    [
      'furniture that is not an old-* asset of the room',
      'rooms.json',
      (j: Json) => (j[0].removals.furniture[0].id = 'sofa-frame'),
      /is not an old-\* asset/,
    ],
    [
      'more wallpaper tasks than walls',
      'rooms.json',
      (j: Json) => (j[0].removals.wallpaperCount.max = 9),
      /up to 9 of/,
    ],
    ['unknown key (strict)', 'styles.json', (j: Json) => (j[0].colour = 'red'), /colour/],
    [
      'unknown style in a variant',
      'variants.json',
      (j: Json) => (j[0].styleId = 'nope'),
      /unknown style "nope"/,
    ],
    [
      'variant id breaking the naming rule',
      'variants.json',
      (j: Json) => (j[0].id = 'living/other'),
      /should be/,
    ],
    ['missing variant for a style', 'variants.json', (j: Json) => j.splice(0, 1), /expected 1/],
    [
      'unknown client style',
      'clients.json',
      (j: Json) => (j[0].favoriteStyleId = 'nope'),
      /unknown style/,
    ],
    [
      'manual order with unknown client',
      'orders.manual.json',
      (j: Json) => (j[0].clientId = 'nope'),
      /unknown client/,
    ],
    [
      'manual order with a wish line nobody translated',
      'orders.manual.json',
      (j: Json) => (j[0].wishKey = 'order.nope.wish'),
      /missing key "order.nope.wish"/,
    ],
    [
      'fixed cleaning with an unknown field',
      'orders.manual.json',
      (j: Json) => (j[1].cleaning = { furniture: 'all', wallpaper: ['L'], floor: false, pool: 1 }),
      /cleaning/,
    ],
    [
      'fixed cleaning with a wall that is not there',
      'orders.manual.json',
      (j: Json) => (j[1].cleaning = { furniture: 'all', wallpaper: ['X'], floor: false }),
      /wallpaper/,
    ],
    [
      'fixed cleaning naming one wall twice',
      'orders.manual.json',
      (j: Json) => (j[1].cleaning = { furniture: 'all', wallpaper: ['L', 'L'], floor: false }),
      /repeats a wall/,
    ],
    [
      'a preset zone the room does not have',
      'orders.manual.json',
      (j: Json) => (j[0].presetZones = ['sofa']),
      /no zone "sofa"/,
    ],
    [
      'preset zones that leave nothing to choose',
      'orders.manual.json',
      (j: Json) =>
        (j[0].presetZones = ['floor', 'walls', 'bath', 'sink', 'curtains', 'light', 'plants']),
      /leaves nothing to choose/,
    ],
    [
      'more trash than the room has spots for',
      'orders.manual.json',
      (j: Json) => (j[0].cleaning.trash = 99),
      /spots for 99 trash/,
    ],
    [
      'duplicate room slot',
      'houses.json',
      (j: Json) => (j[0].slots[1].id = j[0].slots[0].id),
      /duplicate slot/,
    ],
    [
      'zero multiplier (a result must pay)',
      'economy.json',
      (j: Json) => (j.stars.multipliers[0] = 0),
      /above 0/,
    ],
    [
      'descending thresholds',
      'economy.json',
      (j: Json) => (j.stars.thresholds = [0.9, 0.6, 0.3]),
      /ascending/,
    ],
    [
      'closed style without a price',
      'economy.json',
      (j: Json) => delete j.catalog.stylePrices.loft,
      /no price/,
    ],
    [
      'dirt spot outside the grid',
      'rooms.json',
      (j: Json) => (j[0].dirtSpots[0].u = 99),
      /outside the grid/,
    ],
    ['too few dirt spots', 'rooms.json', (j: Json) => (j[0].dirtCounts.trash.max = 50), /spots/],
    [
      'no single-room template',
      'order-templates.json',
      (j: Json) => (j[0].roomTypeIds = ['living', 'living']),
      /single-room/,
    ],
    [
      'recipe with an empty required slot',
      'recipes.json',
      (j: Json) => delete j[0].parts.pattern,
      /living\/floor_scandi: required slot "pattern" is empty/,
    ],
    [
      'recipe with a slot the zone does not have',
      'recipes.json',
      (j: Json) => (j[0].parts.bogus = 'floor-bogus-scandi'),
      /slot "bogus" is not a slot of zone floor/,
    ],
    [
      'recipe with a part of another style',
      'recipes.json',
      (j: Json) => (j[0].parts.pattern = 'floor-pattern-loft'),
      /meta.style is "loft", expected "scandi"/,
    ],
    [
      'recipe with a part that has no art',
      'recipes.json',
      (j: Json) => (j[0].parts.pattern = 'floor-pattern-nope'),
      /no art\/src\/living\/floor-pattern-nope.meta.json/,
    ],
    [
      'recipe with a part of another zone',
      'recipes.json',
      (j: Json) => (j[0].parts.pattern = 'walls-pattern-scandi'),
      /meta.zone is "walls", expected "floor"/,
    ],
    [
      'recipe that no variant uses',
      'recipes.json',
      (j: Json) => j.push({ ...j[0], id: 'living/floor_extra' }),
      /living\/floor_extra: no variant uses this recipe/,
    ],
    [
      'recipe for another zone than its variant',
      'variants.json',
      (j: Json) => (j[0].recipeIds[0] = 'living/walls_scandi'),
      /recipe "living\/walls_scandi" is for living\/walls/,
    ],
    [
      'variant with an unknown recipe',
      'variants.json',
      (j: Json) => (j[0].recipeIds[0] = 'living/nope'),
      /unknown recipe "living\/nope"/,
    ],
    [
      'part that is in no recipe',
      'recipes.json',
      (j: Json) => (j[1].parts.pattern = 'floor-pattern-scandi'),
      /floor-pattern-scandi-b: part is not in any recipe/,
    ],
    [
      'client with a part the generator does not know',
      'clients.json',
      (j: Json) => (j[0].portrait.skin = 'skin_9'),
      /clients.json: anna: skin "skin_9" is not in appearance.json/,
    ],
    [
      'client with two accessories in one slot',
      'clients.json',
      (j: Json) => (j[0].portrait.accessories = ['glasses_round', 'glasses_sun']),
      /anna: two accessories in slot "glasses"/,
    ],
    [
      'client with an unknown accessory',
      'clients.json',
      (j: Json) => (j[0].portrait.accessories = ['monocle']),
      /anna: unknown accessory "monocle"/,
    ],
    [
      'accessory without art',
      'appearance.json',
      (j: Json) => j.accessories.push({ id: 'glasses_nope', slot: 'glasses', ownBy: [] }),
      /accessories "glasses_nope": no art\/src\/portraits\/glasses-nope.meta.json/,
    ],
    [
      'accessory of an unknown style',
      'appearance.json',
      (j: Json) => (j.accessories[0].ownBy = ['nope']),
      /unknown style "nope"/,
    ],
    [
      'accessory in a slot the generator does not roll',
      'appearance.json',
      (j: Json) => (j.slots = j.slots.filter((s: string) => s !== 'jewelry')),
      /slot "jewelry" is not in slots/,
    ],
    [
      'hair colour that is not a token',
      'appearance.json',
      (j: Json) => j.hairColors.push('hair9'),
      /hairColors "hair9" is not a token material/,
    ],
    [
      'hair that is not hair art',
      'appearance.json',
      (j: Json) => j.hairs.push('skin_1'),
      /hairs "skin_1": meta.part is "skin", expected "hair"/,
    ],
    ['chance outside 0..1', 'appearance.json', (j: Json) => (j.slotChance = 1.5), /slotChance/],
    [
      'guest name without a translation',
      'appearance.json',
      (j: Json) => j.nameKeys.push('guest.name.99'),
      /missing key "guest.name.99"/,
    ],
    [
      'named client chance outside 0..1',
      'economy.json',
      (j: Json) => (j.generator.namedClientChance = 2),
      /namedClientChance/,
    ],
    [
      'palette that is not in art/palettes',
      'variants.json',
      (j: Json) => (j[0].palette = 'nope'),
      /palette "nope".*not readable/,
    ],
    [
      'standard palette different from its style',
      'variants.json',
      (j: Json) => (j[0].palette = 'boho'),
      /must equal the style/,
    ],
    [
      'premium set with a palette that is not a premium one',
      'variants.json',
      (j: Json) => (j[1].palettes[3] = 'premium-nope'),
      /"premium-nope" is not a premium palette/,
    ],
    [
      'premium set that lacks one of the four palettes',
      'variants.json',
      (j: Json) => j[1].palettes.pop(),
      /premium palette "premium-midnight" is missing/,
    ],
    [
      'a style with one recipe instead of A and B',
      'variants.json',
      (j: Json) => j[0].recipeIds.pop(),
      /1 recipes, expected 2/,
    ],
    [
      'a named client with an accessory',
      'clients.json',
      (j: Json) => (j[0].portrait.accessories = ['glasses_round']),
      /anna: a named client has no accessories/,
    ],
    [
      'a form of a slot with another potTop than the main pot',
      'recipes.json',
      (j: Json) => {
        const plants = j.find((r: Json) => r.id === 'living/plants_scandi');
        plants.altForms.pot = ['plants-pot-scandi-b-v2'];
      },
      /living\/plants_scandi: form "plants-pot-scandi-b-v2" provides potTop=18/,
    ],
    [
      'a two-room chance outside 0..1',
      'economy.json',
      (j: Json) => (j.generator.twoRoomChance = 1.5),
      /twoRoomChance/,
    ],
    [
      'second style equal to the favorite',
      'clients.json',
      (j: Json) => (j[0].secondaryStyleId = j[0].favoriteStyleId),
      /must differ/,
    ],
    [
      'unknown second style',
      'clients.json',
      (j: Json) => (j[0].secondaryStyleId = 'nope'),
      /unknown secondary style/,
    ],
    [
      'second style missing',
      'clients.json',
      (j: Json) => delete j[0].secondaryStyleId,
      /secondaryStyleId/,
    ],
    [
      'manual order not for the favorite style of its client',
      'orders.manual.json',
      (j: Json) => (j[0].wishStyleId = 'boho'),
      /favorite style of "anna"/,
    ],
    [
      'no client likes an open style',
      'clients.json',
      (j: Json) =>
        j.forEach(
          (c: Json) =>
            c.favoriteStyleId === 'scandi' &&
            ((c.favoriteStyleId = 'loft'), (c.secondaryStyleId = 'boho')),
        ),
      /no client likes the open style "scandi"/,
    ],
    [
      'second style worth more than the favorite',
      'economy.json',
      (j: Json) => (j.scoring.secondary = 1.1),
      /scoring/,
    ],
    [
      'hub layout naming art that is not there',
      'hub.json',
      (j: Json) => (j.scenery[0].asset = 'tree-z'),
      /scenery: no asset "tree-z"/,
    ],
    [
      'house whose facade palette the hub does not have',
      'houses.json',
      (j: Json) => (j[0].facadePalette = 'plum'),
      /house_01: facadePalette "plum"/,
    ],
    [
      'house with more rooms than the facade has windows',
      'houses.json',
      (j: Json) => {
        j[0].slots = [1, 2, 3, 4, 5].map((n) => ({ id: `house_01/r${n}`, roomTypeId: 'living' }));
      },
      /5 rooms, the facade has 4 windows/,
    ],
    [
      'missing translation',
      'i18n/ru.json',
      (j: Json) => delete j['zone.sofa'],
      /missing key "zone.sofa"/,
    ],
  ];

  it('reports a zone whose assets are gone from art/src', () => {
    const dir = mkdtempSync(join(tmpdir(), 'content-'));
    dirs.push(dir);
    cpSync(new URL('../art', import.meta.url), join(dir, 'art'), { recursive: true });
    // The sofa zone is made of parts (Ф5.0b): drop every meta of the zone, not one file.
    const living = join(dir, 'art/src/living');
    for (const file of readdirSync(living).filter((f) => f.endsWith('.meta.json'))) {
      const meta = JSON.parse(readFileSync(join(living, file), 'utf8')) as {
        id: string;
        zone: string | null;
      };
      if (meta.zone === 'sofa' || meta.id === 'pouf') rmSync(join(living, file), { force: true });
    }
    const errors = validateContent(undefined, join(dir, 'art')).errors;
    const zoneErrors = errors.filter((e) => /no "after" asset of zone "sofa"/.test(e));
    expect(zoneErrors).toHaveLength(6); // sofa zone x 3 styles x (standard + premium set)
    expect(zoneErrors.join('\n')).toMatch(/living\/sofa_scandi: no "after" asset of zone "sofa"/);
    // The recipes cannot assemble either, and the parts are gone from the art side.
    expect(errors.join('\n')).toMatch(/living\/sofa_loft: legs "sofa-legs-loft": no art\/src/);
  });

  it('reports a glowing zone whose parts lose their attachment points', () => {
    const dir = mkdtempSync(join(tmpdir(), 'content-'));
    dirs.push(dir);
    cpSync(new URL('../art', import.meta.url), join(dir, 'art'), { recursive: true });
    const file = join(dir, 'art/src/living/light-stem-loft.meta.json');
    const meta = JSON.parse(readFileSync(file, 'utf8')) as { provides?: unknown };
    delete meta.provides;
    writeFileSync(file, JSON.stringify(meta));
    const errors = validateContent(undefined, join(dir, 'art')).errors;
    expect(errors.join('\n')).toMatch(/living\/light_loft: slot "stem" does not provide .*shadeDX/);
  });

  it('reports a missing art folder instead of crashing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'content-'));
    dirs.push(dir);
    cpSync(new URL('../src/content', import.meta.url), dir, { recursive: true });
    const errors = validateContent(dir, join(dir, 'no-art')).errors;
    expect(errors.join('\n')).toMatch(/no "after" asset of zone "floor"/);
    expect(errors.join('\n')).toMatch(/palettes\/scandi.json not readable/);
  });

  it.each(cases)('%s', (_name, file, edit, message) => {
    const errors = broken(file, edit);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.join('\n')).toMatch(message);
  });
});
