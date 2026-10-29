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
  variant: null,
  form: null,
  body: null,
  seat: null,
  attach: null,
  look: null,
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
  'house-facade': asset({
    zone: 'facade',
    part: 'facade',
    footprint: { du: 4, dv: 4 },
    points: windows,
  }),
  'house-door': asset({ zone: 'facade', part: 'door' }),
  'house-roof': asset({
    zone: 'facade',
    part: 'roof',
    seat: 'f',
    points: { chimney: [20, -40] },
  }),
  'house-chimney-f': asset({
    zone: 'facade',
    part: 'chimney',
    seat: 'f',
    attach: 'chimney',
    points: { smoke: [3, -40] },
  }),
  'house-porch': asset({
    zone: 'facade',
    part: 'porch',
    points: { flowers: [-20, 8], 'flowers.2': [20, 8] },
  }),
  'house-fence': asset({ footprint: { du: 5, dv: 5 } }),
  tree: asset({ footprint: { du: 1, dv: 1 } }),
  'window-closed': asset(),
  'window-open': asset(),
  'window-shut': asset({ zone: 'facade' }),
  'window-done-loft': asset(),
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
  themes: { free: 'day', paid: [], front: { u: 4.3, v: 3.8 }, decor: {} },
  background: ['sky'],
  clouds: [{ asset: 'cloud', x: 30, y: 40 }],
  lot: 'lot',
  house: {
    windowSlots: 4,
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
  shape: {
    body: 'classic',
    roof: 'gable',
    windows: 'rect',
    door: 'panel',
    porch: 'canopy',
    fence: 'picket',
    chimney: 'brick',
  },
  windows: [{ state: 'open', look: null }],
  flowers: false,
  markSlot: 0,
  queuedSlots: [],
  ...over,
});

const frames = (list: readonly { frame: string }[]) => list.map((s) => s.frame);

describe('planHub', () => {
  it('builds house parts in the facade palette and the rest in the hub default', () => {
    const plan = planHub(manifest, layout, display());
    expect(frames(plan.behind)).toEqual(['hub/sky@brick', 'hub/cloud@brick']);
    expect(plan.behind.map((s) => s.tiled)).toEqual([true, false]);
    expect(frames(plan.world)).toContain('hub/house-roof@sky');
    expect(frames(plan.world)).toContain('hub/house-fence@brick');
    expect(frames(plan.world)[0]).toBe('hub/lot@brick');
  });

  it('keeps the parts of the house in order, windows right after the facade', () => {
    const names = frames(planHub(manifest, layout, display()).world).filter((f) =>
      /facade|window-|door|roof|chimney|porch/.test(f),
    );
    // Slots past the rooms of the house (one here) are shut.
    expect(names).toEqual([
      'hub/house-facade@sky',
      'hub/window-open@brick',
      'hub/window-shut@sky',
      'hub/window-shut@sky',
      'hub/window-shut@sky',
      'hub/house-door@sky',
      'hub/house-porch@sky',
      'hub/house-roof@sky',
      'hub/house-chimney-f@sky',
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
    expect(frames(plan.world)).toContain('hub/window-done-loft@brick');
    expect(plan.windowCenters[2]).toEqual({ x: 120, y: 205 });
    const done = plan.world.find((s) => s.assetId === 'window-done-loft');
    expect(done).toMatchObject({ x: 100, y: 205 });
  });

  it('sorts standing things by the far corner of the footprint', () => {
    const plan = planHub(manifest, layout, display());
    const ids = plan.world.map((s) => s.assetId);
    // tree at (0,0) is far (key 2) -> before the house (key 8); tree at (5,5) is near (key 12) -> after the fence (10)
    expect(ids.indexOf('tree')).toBeLessThan(ids.indexOf('house-facade'));
    expect(ids.lastIndexOf('tree')).toBe(ids.length - 1);
    expect(ids.indexOf('house-fence')).toBeGreaterThan(ids.indexOf('house-chimney-f'));
    expect(sortKeyAt(assets['house-fence'] as ArtAsset, 0, 0)).toBe(10);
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

  it('hangs a dimmed badge on every window of a room that waits its turn', () => {
    const two = display({
      windows: [
        { state: 'open', look: null },
        { state: 'open', look: null },
      ],
      queuedSlots: [1],
    });
    const plan = planHub(manifest, layout, two);
    expect(plan.mark).toMatchObject({ x: 112, y: 183 });
    expect(plan.queuedMarks).toHaveLength(1);
    expect(plan.queuedMarks[0]!.x).toBe(plan.windowCenters[1]!.x + layout.mark.dx);
    expect(planHub(manifest, layout, display()).queuedMarks).toEqual([]);
  });

  it('builds the parts the shape names: the chimney of the roof side, the windows of the form', () => {
    const arch = { ...assets['window-closed']!, points: null };
    const shaped: ArtManifest = {
      ...manifest,
      rooms: {
        hub: {
          ...manifest.rooms.hub!,
          assets: {
            ...assets,
            'house-roof-hip-tall': { ...assets['house-roof']!, seat: 'r' },
            'house-chimney-pipe-r': assets['house-chimney-f']!,
            'house-facade-tall': assets['house-facade']!,
            'window-open-arch': arch,
            'window-shut-arch': { ...arch, zone: 'facade' },
            'house-door-arch': assets['house-door']!,
            'house-porch-deck': assets['house-porch']!,
            'house-fence-hedge': assets['house-fence']!,
          },
        },
      },
    };
    const shape = {
      body: 'tall',
      roof: 'hip',
      windows: 'arch',
      door: 'arch',
      porch: 'deck',
      fence: 'hedge',
      chimney: 'pipe',
    };
    const names = frames(planHub(shaped, layout, display({ shape })).world);
    for (const frame of [
      'hub/house-facade-tall@sky',
      'hub/house-roof-hip-tall@sky',
      'hub/house-chimney-pipe-r@sky',
      'hub/window-open-arch@brick',
      'hub/window-shut-arch@sky',
      'hub/house-door-arch@sky',
      'hub/house-porch-deck@sky',
      'hub/house-fence-hedge@brick',
    ]) {
      expect(names, frame).toContain(frame);
    }
  });

  it('starts the smoke at the chimney point and reports missing art', () => {
    const plan = planHub(manifest, layout, display());
    // The chimney stands on the point of the roof (100 + 20, 200 - 40); the smoke rises from its own point.
    expect(plan.smokeFrom).toEqual({ x: 123, y: 120 });
    expect(plan.smoke[0]).toMatchObject({ x: 124, y: 118 });
    expect(() => planHub(manifest, { ...layout, lot: 'nope' }, display())).toThrow(
      /no asset "nope"/,
    );
  });
});
