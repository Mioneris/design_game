import { describe, expect, it } from 'vitest';
import { parcelKindOf } from '../src/application/parcel-kind';
import type { ZoneId } from '../src/domain/ids';
import { loadGameContent, loadParcels } from '../src/content';

const zone = (id: string): ZoneId => id as ZoneId;

describe('parcels.json', () => {
  const config = loadParcels();
  const content = loadGameContent();

  it('furniture comes in a box, a rug and curtains in a roll, lamps and plants in bubble wrap', () => {
    expect(parcelKindOf(config, zone('sofa'))).toBe('box');
    expect(parcelKindOf(config, zone('rug'))).toBe('roll');
    expect(parcelKindOf(config, zone('curtains'))).toBe('roll');
    expect(parcelKindOf(config, zone('light'))).toBe('bubble');
    expect(parcelKindOf(config, zone('bed'))).toBe('wrap');
  });

  it('a surface (floor, walls) has no parcel', () => {
    expect(parcelKindOf(config, zone('floor'))).toBeNull();
    expect(parcelKindOf(config, zone('walls'))).toBeNull();
  });

  it('a premium look of a floor or a wall comes in a roll, any other zone as the standard one', () => {
    expect(parcelKindOf(config, zone('floor'), true)).toBe('roll');
    expect(parcelKindOf(config, zone('walls'), true)).toBe('roll');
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

  it('has bubbles to pop and a sane size range', () => {
    expect(config.bubbles.length).toBeGreaterThanOrEqual(4);
    expect(config.scale.min).toBeLessThanOrEqual(1);
    expect(config.scale.max).toBeGreaterThanOrEqual(1);
  });
});
