import { describe, expect, it } from 'vitest';
import { bandOf, parcelKindOf } from '../src/application/parcel-kind';
import type { ZoneId } from '../src/domain/ids';
import { loadGameContent, loadParcels } from '../src/content';

const zone = (id: string): ZoneId => id as ZoneId;

describe('parcels.json', () => {
  const config = loadParcels();
  const content = loadGameContent();

  it('furniture comes in a box, a rug and curtains in a long box, a bed in a crate, lamps and plants in bubble wrap', () => {
    expect(parcelKindOf(config, zone('sofa'))).toBe('box');
    expect(parcelKindOf(config, zone('rug'))).toBe('long');
    expect(parcelKindOf(config, zone('curtains'))).toBe('long');
    expect(parcelKindOf(config, zone('light'))).toBe('bubble');
    expect(parcelKindOf(config, zone('bed'))).toBe('crate');
  });

  it('a surface (floor, walls) has no parcel', () => {
    expect(parcelKindOf(config, zone('floor'))).toBeNull();
    expect(parcelKindOf(config, zone('walls'))).toBeNull();
  });

  it('a premium look of a floor or a wall comes in a long box with a band of its pattern, any other zone as the standard one', () => {
    expect(parcelKindOf(config, zone('floor'), true)).toBe('long');
    expect(parcelKindOf(config, zone('walls'), true)).toBe('long');
    expect(bandOf(config, zone('floor'))).toBe('long-band-floor');
    expect(bandOf(config, zone('walls'))).toBe('long-band-wall');
    expect(bandOf(config, zone('rug'))).toBe('long-band-rug');
    expect(bandOf(config, zone('curtains'))).toBe('long-band-curtain');
    expect(bandOf(config, zone('sofa'))).toBeNull();
    expect(parcelKindOf(config, zone('sofa'), true)).toBe('box');
    expect(parcelKindOf(config, zone('light'), true)).toBe('bubble');
  });

  it('only names zones that exist', () => {
    for (const id of Object.keys(config.premiumKindByZone)) {
      expect(
        [...content.roomTypes.values()].some((r) => r.zones.some((z) => z.id === zone(id))),
        id,
      ).toBe(true);
    }
    const zones = new Set([...content.roomTypes.values()].flatMap((r) => r.zones.map((z) => z.id)));
    for (const id of Object.keys(config.kindByZone)) expect(zones.has(zone(id)), id).toBe(true);
  });

  it('a long box has a band wherever it is used', () => {
    for (const [id, kind] of [
      ...Object.entries(config.kindByZone),
      ...Object.entries(config.premiumKindByZone),
    ]) {
      if (kind === 'long') expect(bandOf(config, zone(id)), id).not.toBeNull();
    }
  });

  it('has the 14 bubbles of the wrap and a sane size range', () => {
    expect(config.bubbles).toHaveLength(14);
    expect(config.scale.min).toBeLessThanOrEqual(1);
    expect(config.scale.max).toBeGreaterThanOrEqual(1);
  });
});
