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

  it('every variant is a zone plus a palette: standard ones use their style, premium has none', () => {
    const variants = [...loadGameContent().variants.values()];
    for (const v of variants) {
      if (v.tier === 'standard') expect(v.palette).toBe(v.styleId);
      else expect(v).not.toHaveProperty('styleId');
    }
    expect(new Set(variants.filter((v) => v.tier === 'premium').map((v) => v.palette))).toEqual(
      new Set(['premium']),
    );
  });

  it('every client has a second style of their own', () => {
    for (const client of loadGameContent().clients.values()) {
      expect(client.secondaryStyleId).not.toBe(client.favoriteStyleId);
    }
  });

  it('the living room has 7 zones, 3 styles x 7 standard variants, a premium per zone', () => {
    const content = loadGameContent();
    expect(content.roomTypes.get('living' as never)?.zones).toHaveLength(7);
    const variants = [...content.variants.values()];
    expect(variants.filter((v) => v.tier === 'standard')).toHaveLength(21);
    expect(variants.filter((v) => v.tier === 'premium')).toHaveLength(7);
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
        game.selectVariant(session.rooms[0]!.slotId, V(`living/${zone.id}_${manual.wishStyleId}`));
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
          game.selectVariant(room.slotId, V(`living/${zone.id}_scandi`));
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
    ['duplicate house', 'houses.json', (j: Json) => (j[1].id = j[0].id), /duplicate house/],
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
      'palette that is not in art/palettes',
      'variants.json',
      (j: Json) => (j[1].palette = 'nope'),
      /palette "nope".*not readable/,
    ],
    [
      'standard palette different from its style',
      'variants.json',
      (j: Json) => (j[1].palette = 'boho'),
      /must equal the style/,
    ],
    [
      'premium variant on a regular palette',
      'variants.json',
      (j: Json) => (j[3].palette = 'scandi'),
      /must use palette "premium"/,
    ],
    [
      'premium variant with a style',
      'variants.json',
      (j: Json) => (j[3].styleId = 'scandi'),
      /premium variant has no style/,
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
    expect(errors).toHaveLength(4); // sofa zone x (3 standard + 1 premium)
    expect(errors.join('\n')).toMatch(/living\/sofa_scandi: no "after" asset of zone "sofa"/);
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
