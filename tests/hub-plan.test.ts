import { describe, expect, it } from 'vitest';
import type { HubLayout } from '../src/application/hub-layout';
import type { ArtAsset, ArtManifest } from '../src/presentation/art-manifest';
import { planHub, sortKeyAt, type HubDisplay } from '../src/presentation/hub-plan';

const asset = (over: Partial<ArtAsset> = {}): ArtAsset => ({
  state: 'both',
  layer: 'object',
  zone: null,
  order: 0,
  sortKey: 0,
  size: [10, 10],
  anchor: [5, 5],
  place: { u: 0, v: 0, z: 0 },
  plane: null,
  footprint: { du: 0, dv: 0 },
  animation: null,
  interaction: null,
  kind: null,
  part: null,
  style: null,
  slotOrder: null,
  pass: null,
  premium: false,
  recipe: null,
  provides: null,
  emotion: null,
  nineSlice: null,
  colorways: null,
  points: null,
  ...over,
});

const windows = Object.fromEntries(
  [0, 1, 2, 3].map((n) => [`window.${n}`, [10 * n, 5] as [number, number]]),
);
const assets: Record<string, ArtAsset> = {
  sky: asset({ layer: 'slab', order: 0 }),
  lot: asset({ layer: 'floor', footprint: { du: 6, dv: 6 } }),
  facade: asset({ zone: 'facade', part: 'facade', footprint: { du: 4, dv: 4 }, points: windows }),
  roof: asset({ zone: 'facade', part: 'roof' }),
  chimney: asset({ zone: 'facade', part: 'chimney', points: { smoke: [3, -40] } }),
  porch: asset({
    zone: 'facade',
    part: 'porch',
    points: { flowers: [-20, 8], 'flowers.2': [20, 8] },
  }),
  fence: asset({ footprint: { du: 5, dv: 5 } }),
  tree: asset({ footprint: { du: 1, dv: 1 } }),
  'win-closed': asset(),
  'win-open': asset(),
  'win-done-loft': asset(),
  flowers: asset(),
  puff: asset({ layer: 'fx' }),
  mark: asset({ layer: 'fx' }),
  fly: asset({ layer: 'fx' }),
  cloud: asset({ layer: 'slab', order: 1 }),
};
const manifest = {
  defaultPalette: 'scandi',
  palettes: [],
  rooms: {
    hub: {
      startup: true,
      textureScale: 2,
      palettes: ['brick', 'sky'],
      defaultPalette: 'brick',
      assets,
    },
  },
  atlases: [
    {
      key: 'hub',
      room: 'hub',
      lazy: false,
      json: '',
      pages: [],
      frames: 0,
      palettes: ['brick', 'sky'],
      zones: [],
      bytes: 0,
    },
  ],
} as unknown as ArtManifest;

const layout: HubLayout = {
  origin: { x: 100, y: 200 },
  fieldColor: '#86c97f',
  veilColor: '#ffe8a3',
  background: ['sky'],
  clouds: [{ asset: 'cloud', x: 30, y: 40 }],
  lot: 'lot',
  house: {
    parts: ['facade', 'roof', 'chimney', 'porch'],
    fence: 'fence',
    windowSlots: 4,
    windowClosed: 'win-closed',
    windowOpen: 'win-open',
    windowDonePrefix: 'win-done-',
    flowers: 'flowers',
    flowerPoints: ['flowers', 'flowers.2'],
  },
  scenery: [
    { asset: 'tree', u: 0, v: 0 },
    { asset: 'tree', u: 5, v: 5 },
  ],
  smoke: { asset: 'puff', puffs: [{ dx: 1, dy: -2, scale: 1 }] },
  butterflies: { asset: 'fly', spots: [{ x: 7, y: 8 }] },
  mark: { asset: 'mark', dx: 12, dy: -22 },
};

const display = (over: Partial<HubDisplay> = {}): HubDisplay => ({
  facadePalette: 'sky',
  windows: [{ state: 'open', look: null }],
  flowers: false,
  markSlot: 0,
  ...over,
});

const frames = (list: readonly { frame: string }[]) => list.map((s) => s.frame);

describe('planHub', () => {
  it('builds house parts in the facade palette and the rest in the hub default', () => {
    const plan = planHub(manifest, layout, display());
    expect(frames(plan.behind)).toEqual(['hub/sky@brick', 'hub/cloud@brick']);
    expect(plan.behind.map((s) => s.tiled)).toEqual([true, false]);
    expect(frames(plan.world)).toContain('hub/roof@sky');
    expect(frames(plan.world)).toContain('hub/fence@brick');
    expect(frames(plan.world)[0]).toBe('hub/lot@brick');
  });

  it('keeps the parts of the house in order, windows right after the facade', () => {
    const names = frames(planHub(manifest, layout, display()).world).filter((f) =>
      /facade|win-|roof|chimney|porch/.test(f),
    );
    expect(names).toEqual([
      'hub/facade@sky',
      'hub/win-open@brick',
      'hub/win-closed@brick',
      'hub/win-closed@brick',
      'hub/win-closed@brick',
      'hub/roof@sky',
      'hub/chimney@sky',
      'hub/porch@sky',
    ]);
  });

  it('puts windows at the points of the facade and shows the state of each room', () => {
    const plan = planHub(
      manifest,
      layout,
      display({
        windows: [
          { state: 'done', look: 'loft' },
          { state: 'open', look: null },
        ],
      }),
    );
    expect(frames(plan.world)).toContain('hub/win-done-loft@brick');
    expect(plan.windowCenters[2]).toEqual({ x: 120, y: 205 });
    const done = plan.world.find((s) => s.assetId === 'win-done-loft');
    expect(done).toMatchObject({ x: 100, y: 205 });
  });

  it('sorts standing things by the far corner of the footprint', () => {
    const plan = planHub(manifest, layout, display());
    const ids = plan.world.map((s) => s.assetId);
    // tree at (0,0) is far (key 2) -> before the house (key 8); tree at (5,5) is near (key 12) -> after the fence (10)
    expect(ids.indexOf('tree')).toBeLessThan(ids.indexOf('facade'));
    expect(ids.lastIndexOf('tree')).toBe(ids.length - 1);
    expect(ids.indexOf('fence')).toBeGreaterThan(ids.indexOf('chimney'));
    expect(sortKeyAt(assets.fence as ArtAsset, 0, 0)).toBe(10);
  });

  it('adds flowers at the porch only once a room is done', () => {
    expect(frames(planHub(manifest, layout, display()).world)).not.toContain('hub/flowers@brick');
    const plan = planHub(manifest, layout, display({ flowers: true }));
    const flowers = plan.world.filter((s) => s.assetId === 'flowers');
    expect(flowers.map((s) => [s.x, s.y])).toEqual([
      [80, 208],
      [120, 208],
    ]);
  });

  it('hangs the badge on the marked window, none without a mark', () => {
    expect(planHub(manifest, layout, display()).mark).toMatchObject({ x: 112, y: 183 });
    expect(planHub(manifest, layout, display({ markSlot: null })).mark).toBeNull();
  });

  it('starts the smoke at the chimney point and reports missing art', () => {
    const plan = planHub(manifest, layout, display());
    expect(plan.smokeFrom).toEqual({ x: 103, y: 160 });
    expect(plan.smoke[0]).toMatchObject({ x: 104, y: 158 });
    expect(() => planHub(manifest, { ...layout, lot: 'nope' }, display())).toThrow(
      /no asset "nope"/,
    );
  });
});
