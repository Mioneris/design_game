import { describe, expect, it } from 'vitest';
import { premiumItems, premiumRooms, premiumStyles } from '../src/gallery/premium-recipes';
import type { ArtAsset, ArtManifest } from '../src/presentation/art-manifest';
import { planItem } from '../src/presentation/item-plan';

const asset = (over: Partial<ArtAsset>): ArtAsset => ({
  state: 'after',
  layer: 'object',
  zone: 'table',
  order: 0,
  sortKey: 8.9,
  size: [10, 10],
  anchor: [5, 5],
  place: { u: 2.3, v: 1.9, z: 0 },
  plane: null,
  footprint: { du: 2.2, dv: 2.5 },
  animation: null,
  interaction: null,
  kind: 'part',
  part: null,
  style: 'loft',
  slotOrder: 0,
  pass: null,
  premium: true,
  recipe: 'pa',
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

const manifest = {
  version: 1,
  palettes: [{ id: 'premium-gold', name: 'Gold', ad: true, recipe: true, glow: '#ffe28a' }],
  defaultPalette: 'scandi',
  rooms: {
    kitchen: {
      startup: false,
      textureScale: 4,
      assets: {
        'table-chairs-loft-pa-back': asset({ part: 'chairs', pass: 'back', slotOrder: 0 }),
        'table-chairs-loft-pa-front': asset({ part: 'chairs', pass: 'front', slotOrder: 2 }),
        'table-top-loft-pa': asset({ part: 'top', slotOrder: 1 }),
        'table-top-loft-pb': asset({ part: 'top', slotOrder: 1, recipe: 'pb' }),
        'table-top-scandi-pa': asset({ part: 'top', slotOrder: 1, style: 'scandi' }),
        'table-top-loft': asset({ part: 'top', slotOrder: 1, premium: false, recipe: null }),
      },
    },
    living: { startup: true, textureScale: 4, assets: {} },
  },
  atlases: [
    {
      key: 'kitchen-premium-gold-table',
      room: 'kitchen',
      lazy: true,
      palettes: ['premium-gold'],
      zones: ['table'],
    },
  ],
} as unknown as ArtManifest;

describe('gallery premium recipes', () => {
  it('lists the rooms and styles that have premium parts', () => {
    expect(premiumRooms(manifest)).toEqual(['kitchen']);
    expect(premiumStyles(manifest, 'kitchen')).toEqual(['loft', 'scandi']);
  });

  it('builds a zone from the parts of one style and recipe, passes included', () => {
    const [item] = premiumItems(manifest, 'kitchen', 'loft', 'pa');
    expect(item?.zone.id).toBe('table');
    expect(item?.zone.slots.map((s) => [s.id, s.passes])).toEqual([
      ['chairs', ['back', 'front']],
      ['top', []],
    ]);
    expect(item?.recipe.parts).toEqual({
      chairs: 'table-chairs-loft-pa',
      top: 'table-top-loft-pa',
    });
  });

  it('skips the regular parts and the other recipe', () => {
    const [pb] = premiumItems(manifest, 'kitchen', 'loft', 'pb');
    expect(pb?.recipe.parts).toEqual({ top: 'table-top-loft-pb' });
    expect(premiumItems(manifest, 'living', 'loft', 'pa')).toEqual([]);
  });

  it('gives planItem the parts in slotOrder and the premium atlas of the palette and zone', () => {
    const [item] = premiumItems(manifest, 'kitchen', 'loft', 'pa');
    const plan = planItem(manifest, item!.zone, item!.recipe, 'premium-gold');
    expect(plan.sprites.map((s) => s.assetId)).toEqual([
      'table-chairs-loft-pa-back',
      'table-top-loft-pa',
      'table-chairs-loft-pa-front',
    ]);
    expect(plan.sprites.every((s) => s.atlas === 'kitchen-premium-gold-table')).toBe(true);
  });
});
