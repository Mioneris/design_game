import { describe, expect, it } from 'vitest';
import {
  atlasFor,
  frameName,
  paletteFor,
  variesByPalette,
  type ArtAsset,
  type ArtManifest,
} from '../src/presentation/art-manifest';

const base: ArtAsset = {
  state: 'after',
  layer: 'object',
  zone: 'sofa',
  order: 0,
  sortKey: 1,
  size: [10, 10],
  anchor: [0, 0],
  place: { u: 0, v: 0, z: 0 },
  plane: null,
  footprint: { du: 1, dv: 1 },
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
};

const manifest = {
  defaultPalette: 'scandi',
  atlases: [
    { key: 'living', room: 'living', palettes: ['scandi', 'loft'], zones: [] },
    { key: 'living-premium', room: 'living', palettes: ['premium'], zones: [] },
    { key: 'living-premium-gold-rug', room: 'living', palettes: ['premium-gold'], zones: ['rug'] },
    {
      key: 'living-premium-gold-sofa',
      room: 'living',
      palettes: ['premium-gold'],
      zones: ['sofa'],
    },
  ],
} as unknown as ArtManifest;

describe('art manifest lookups', () => {
  it('names frames <room>/<asset>@<palette>', () => {
    expect(frameName('living', 'sofa', 'loft')).toBe('living/sofa@loft');
  });

  it('recolours only zone items of the after state', () => {
    expect(variesByPalette(base)).toBe(true);
    expect(variesByPalette({ ...base, zone: null })).toBe(false);
    expect(variesByPalette({ ...base, state: 'before' })).toBe(false);
    expect(paletteFor(manifest, { ...base, zone: null }, 'loft')).toBe('scandi');
    expect(paletteFor(manifest, base, 'loft')).toBe('loft');
  });

  it('finds the atlas that holds a palette', () => {
    expect(atlasFor(manifest, 'living', 'loft')?.key).toBe('living');
    expect(atlasFor(manifest, 'living', 'premium')?.key).toBe('living-premium');
    expect(atlasFor(manifest, 'kitchen', 'loft')).toBeUndefined();
  });

  it('finds the premium recipe atlas of the palette and the zone', () => {
    expect(atlasFor(manifest, 'living', 'premium-gold', 'sofa')?.key).toBe(
      'living-premium-gold-sofa',
    );
    expect(atlasFor(manifest, 'living', 'premium-gold', 'rug')?.key).toBe(
      'living-premium-gold-rug',
    );
    expect(atlasFor(manifest, 'living', 'premium-gold', 'light')).toBeUndefined();
    expect(atlasFor(manifest, 'living', 'loft', 'sofa')?.key).toBe('living');
  });
});
