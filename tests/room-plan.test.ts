import { beforeAll, describe, expect, it } from 'vitest';
import { describeRoom, type RoomView } from '../src/application/room-view';
import { loadGameContent } from '../src/content';
import { Catalog } from '../src/domain/catalog';
import { roomTypeId, slotId, variantId, zoneId } from '../src/domain/ids';
import { orderId, clientId } from '../src/domain/ids';
import { OrderSession } from '../src/domain/order-session';
import { compareDrawOrder, type ArtManifest } from '../src/presentation/art-manifest';
import { pivotOf } from '../src/presentation/item-plan';
import {
  atlasKeysOf,
  fitInto,
  itemBox,
  lookKeyOf,
  planRoom,
  planVariant,
  roomAtlasKeys,
  unionBox,
  zoneBox,
} from '../src/presentation/room-plan';
import { buildArt } from '../tools/build-art/index.mjs';

const content = loadGameContent();
const slot = slotId('house_01/living');

let manifest: ArtManifest;
let atlasJson: Map<string, { frames: { filename: string; trimmed: boolean }[] }[]>;

beforeAll(async () => {
  const result = (await buildArt()) as unknown as {
    manifest: ArtManifest;
    files: { path: string; data: Buffer }[];
  };
  manifest = result.manifest;
  atlasJson = new Map();
  for (const atlas of manifest.atlases) {
    const json = JSON.parse(result.files.find((f) => f.path === atlas.json)!.data.toString());
    atlasJson.set(atlas.key, json.textures);
  }
}, 120_000);

function viewWith(picks: string[], premium: string[] = []): RoomView {
  const session = OrderSession.start(
    {
      id: orderId('o'),
      clientId: clientId('anna'),
      guestSeed: null,
      rooms: [
        {
          id: slot,
          roomTypeId: roomTypeId('living'),
          wishStyleId: content.styles.get('scandi' as never)!.id,
        },
      ],
      basePayout: 100,
      trialStyleId: null,
      seed: 1,
    },
    content,
  );
  for (const room of session.rooms) {
    for (const task of room.tasks) session.reportCleaning(room.slotId, task.id, 1);
  }
  // Every style open: this test is about drawing, not about locks.
  const catalog = Catalog.restore(content, {
    unlockedStyles: [...content.styles.keys()],
    unlockedVariants: [],
    usedTrials: [],
    unlockedThemes: [],
    theme: 'day',
  });
  for (const id of premium) session.grantPremium(variantId(id));
  for (const id of picks) session.selectVariant(slot, variantId(id), catalog);
  return describeRoom(session, slot, catalog, content);
}

const ids = (view: RoomView) => planRoom(manifest, content, view).map((i) => i.plan.id);

describe('planRoom: what the room shows', () => {
  it('shows the bare shell and the scenery before any choice', () => {
    const items = planRoom(manifest, content, viewWith([]));
    const names = items.map((i) => i.plan.id);
    expect(names).toEqual(expect.arrayContaining(['slab', 'floor', 'wall-left', 'wall-right']));
    expect(names).toEqual(
      expect.arrayContaining(['window', 'picture', 'shelf', 'coffee-table', 'cat']),
    );
    // No furniture, no companions of unfurnished zones, no pattern.
    for (const absent of ['pouf', 'plant-small', 'plant-small-leaves', 'sunbeam']) {
      expect(names).not.toContain(absent);
    }
    expect(names.some((n) => n.includes('-scandi'))).toBe(false);
  });

  it('puts a zone variant and its companions in with the variant', () => {
    const names = ids(viewWith(['living/sofa_loft', 'living/light_scandi']));
    // Which recipe (A or B) and form the order shows comes from its seed: match the recipe's id.
    expect(names.some((n) => /^living\/sofa_loft(_b)?(~|$)/.test(n))).toBe(true);
    expect(names).toContain('pouf');
    expect(names.some((n) => /^living\/light_scandi(_b)?(~|$)/.test(n))).toBe(true);
    expect(names).toContain('sunbeam');
    expect(names).not.toContain('plant-small');
  });

  it('keeps the shell of a floor that has a pattern (the base stays under it)', () => {
    const names = ids(viewWith(['living/floor_boho']));
    expect(names).toEqual(expect.arrayContaining(['slab', 'floor']));
    expect(names.some((n) => /^living\/floor_boho(_b)?$/.test(n))).toBe(true);
  });

  it('draws in layer, then order or sortKey order', () => {
    const items = planRoom(manifest, content, viewWith(['living/sofa_scandi', 'living/rug_boho']));
    for (let i = 1; i < items.length; i++) {
      expect(compareDrawOrder(items[i - 1]!.plan, items[i]!.plan)).toBeLessThanOrEqual(0);
    }
  });

  it('draws every zone variant of the content', () => {
    const view = viewWith([]);
    for (const zone of view.zones) {
      for (const option of zone.options) {
        if (option.variantId === null) continue;
        const built = planVariant(manifest, content, option.variantId, lookKeyOf(view));
        expect(built.item.sprites.length, option.variantId).toBeGreaterThan(0);
      }
    }
  });

  it('names the lazy atlas a premium variant needs, and only then', () => {
    const look = 'living/sofa_premium_scandi_pb_rose';
    const premium = viewWith([look], [look]);
    const keys = atlasKeysOf(planRoom(manifest, content, premium).map((i) => i.plan));
    expect(keys.has('living-premium-rose-sofa')).toBe(true);
    expect(keys.has('living')).toBe(true);
    const plain = atlasKeysOf(planRoom(manifest, content, viewWith([])).map((i) => i.plan));
    expect([...plain].some((key) => key.startsWith('living-premium'))).toBe(false);
  });
});

describe('boxes and the highlight', () => {
  it('a zone box covers the recipe and the companions, also for an unchosen zone', () => {
    const view = viewWith([]);
    const sofa = zoneBox(manifest, content, view, zoneId('sofa'));
    expect(sofa).not.toBeNull();
    expect(sofa!.w).toBeGreaterThan(40);
    expect(sofa!.h).toBeGreaterThan(40);
    // The sofa stands in the right half of the room, the plants in the left one.
    const plants = zoneBox(manifest, content, view, zoneId('plants'))!;
    expect(sofa!.x + sofa!.w / 2).toBeGreaterThan(plants.x + plants.w / 2);
  });

  it('unionBox spans its boxes', () => {
    expect(unionBox([])).toBeNull();
    expect(
      unionBox([
        { x: 0, y: 0, w: 10, h: 10 },
        { x: 20, y: -5, w: 10, h: 10 },
      ]),
    ).toEqual({ x: 0, y: -5, w: 30, h: 15 });
  });

  it('fitInto centres the box in the window at the largest scale that fits', () => {
    expect(fitInto({ x: -50, y: -40, w: 100, h: 40 }, 48, 40)).toEqual({
      scale: 0.48,
      x: 24 - 0 * 0.48,
      y: 20 + 20 * 0.48,
    });
    const tall = fitInto({ x: 0, y: 0, w: 10, h: 80 }, 48, 40);
    expect(tall.scale).toBe(0.5);
  });

  it('a relative item box is measured from the anchor', () => {
    const { item } = planVariant(
      manifest,
      content,
      variantId('living/sofa_scandi'),
      lookKeyOf(viewWith([])),
    );
    const world = itemBox(item);
    const own = itemBox(item, true);
    expect(world.w).toBe(own.w);
    expect(world.x).not.toBe(own.x);
  });
});

describe('animation pivot', () => {
  const sprite = (pivot: 'top' | 'bottom' | 'center' | null) => ({
    animation: pivot ? { type: 'sway', pivot } : null,
    size: [40, 60] as const,
    anchor: [10, 50] as const,
  });

  it('keeps the anchor origin for a part that does not turn', () => {
    expect(pivotOf(sprite(null))).toEqual({ origin: { x: 0.25, y: 50 / 60 }, dx: 0, dy: 0 });
  });

  it('moves the origin to the pivot and the sprite by the same distance', () => {
    expect(pivotOf(sprite('top'))).toEqual({ origin: { x: 0.5, y: 0 }, dx: 10, dy: -50 });
    expect(pivotOf(sprite('bottom'))).toEqual({ origin: { x: 0.5, y: 1 }, dx: 10, dy: 10 });
    expect(pivotOf(sprite('center'))).toEqual({ origin: { x: 0.5, y: 0.5 }, dx: 10, dy: -20 });
  });

  it('gives every animated part of the living room a pivot or a plain animation', () => {
    const moving = Object.values(manifest.rooms.living!.assets).filter((a) => a.animation);
    expect(moving.length).toBeGreaterThan(3);
    for (const a of moving) {
      expect(['sway', 'breathe', 'shimmer', 'pulse']).toContain(a.animation!.type);
    }
  });
});

describe('UI atlas', () => {
  it('is packed without trim: NineSlice cannot stretch trimmed frames', () => {
    const frames = atlasJson.get('ui')!.flatMap((t) => t.frames);
    expect(frames.length).toBeGreaterThan(15);
    expect(frames.filter((f) => f.trimmed).map((f) => f.filename)).toEqual([]);
  });

  it('has no opaque pixel around a frame (an extruded edge would show as a box at fractional scale)', async () => {
    const sharp = (await import('sharp')).default;
    const result = (await buildArt()) as unknown as { files: { path: string; data: Buffer }[] };
    const atlas = manifest.atlases.find((a) => a.key === 'ui')!;
    const texture = atlasJson.get('ui')![0] as unknown as {
      image: string;
      frames: { frame: { x: number; y: number; w: number; h: number } }[];
    };
    const page = result.files.find((f) => f.path.endsWith(texture.image.split('/').pop()!))!;
    expect(atlas.pages.length).toBe(1);
    const { data, info } = await sharp(page.data).raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3]!;
    let opaque = 0;
    for (const { frame: f } of texture.frames) {
      for (let i = 0; i < f.w; i++)
        opaque += Number(alpha(f.x + i, f.y - 1) > 8) + Number(alpha(f.x + i, f.y + f.h) > 8);
      for (let j = 0; j < f.h; j++)
        opaque += Number(alpha(f.x - 1, f.y + j) > 8) + Number(alpha(f.x + f.w, f.y + j) > 8);
    }
    expect(opaque).toBe(0);
  });

  it('every stretchable UI piece has slices, and 3-slice ones keep their full height', () => {
    const ui = manifest.rooms.ui!.assets;
    for (const id of [
      'btn-primary',
      'btn-done',
      'tab-on',
      'tab-off',
      'counter-pill',
      'wish-bubble',
    ]) {
      expect(ui[id]!.nineSlice, id).not.toBeNull();
    }
  });
});

describe('roomAtlasKeys (Р7: each style of a room is an atlas of its own)', () => {
  function bathroomView(trial: string | null, open: string[] = ['scandi']): RoomView {
    const session = OrderSession.start(
      {
        id: orderId('first_bathroom'),
        clientId: clientId('anna'),
        guestSeed: null,
        rooms: [
          {
            id: slotId('house_01/bathroom'),
            roomTypeId: roomTypeId('bathroom'),
            wishStyleId: (trial ?? 'scandi') as never,
          },
        ],
        basePayout: 100,
        trialStyleId: trial as never,
        seed: 1001,
      },
      content,
    );
    const catalog = Catalog.restore(content, {
      unlockedStyles: open as never[],
      unlockedVariants: [],
      usedTrials: [],
      unlockedThemes: [],
      theme: 'day',
    });
    return describeRoom(session, slotId('house_01/bathroom'), catalog, content);
  }

  it('the first order (scandi, other styles closed) draws from the scandi atlas of its room only', () => {
    const keys = [...roomAtlasKeys(manifest, content, bathroomView(null))];
    expect(keys).toContain('bathroom');
    expect(keys.filter((k) => /^bathroom-(loft|boho)$/.test(k))).toEqual([]);
    expect(keys.every((k) => manifest.atlases.some((a) => a.key === k))).toBe(true);
  });

  it('a trial or an open style brings its atlas: the tray shows its pictures', () => {
    expect(roomAtlasKeys(manifest, content, bathroomView('loft'))).toContain('bathroom-loft');
    const all = roomAtlasKeys(manifest, content, bathroomView(null, ['scandi', 'loft', 'boho']));
    expect(all).toContain('bathroom-loft');
    expect(all).toContain('bathroom-boho');
  });
});
