import { describe, expect, it } from 'vitest';
import { loadParcels } from '../src/content';
import { holdModeFor, isSurfaceZone, swapAlphas } from '../src/presentation/parcel-hold';
import { parcelKindOf } from '../src/application/parcel-kind';
import type { ZoneId } from '../src/domain/ids';

const zone = (id: string): ZoneId => id as ZoneId;

describe('what a parcel holds back', () => {
  const config = loadParcels();

  it('a box or a roll hides the new thing, a see-through wrap shows it', () => {
    expect(holdModeFor('box', false)).toBe('hide');
    expect(holdModeFor('roll', false)).toBe('hide');
    expect(holdModeFor('wrap', false)).toBe('show');
    expect(holdModeFor('bubble', false)).toBe('show');
  });

  it('a surface never hides: the old pattern stays and the new one fades in, whatever the parcel', () => {
    for (const kind of ['box', 'roll', 'wrap', 'bubble'] as const) {
      expect(holdModeFor(kind, true), kind).toBe('swap');
    }
  });

  it('the floor and the walls of a gift are swapped, every other zone is a thing', () => {
    for (const id of ['floor', 'walls']) {
      const kind = parcelKindOf(config, zone(id), true);
      expect(kind, id).not.toBeNull();
      expect(holdModeFor(kind!, isSurfaceZone(config, id))).toBe('swap');
    }
    for (const id of ['sofa', 'rug', 'curtains', 'light', 'plants', 'bed']) {
      expect(isSurfaceZone(config, id), id).toBe(false);
    }
  });

  it('every zone that has no standard parcel is a surface (and the other way round)', () => {
    for (const id of ['floor', 'walls']) {
      expect(parcelKindOf(config, zone(id))).toBeNull();
      expect(isSurfaceZone(config, id)).toBe(true);
    }
    for (const id of Object.keys(config.kindByZone)) expect(isSurfaceZone(config, id)).toBe(false);
  });

  it('the crossfade starts on the old pattern alone and ends on the new one alone', () => {
    expect(swapAlphas(0)).toEqual({ incoming: 0, outgoing: 1 });
    expect(swapAlphas(1)).toEqual({ incoming: 1, outgoing: 0 });
    expect(swapAlphas(0.25)).toEqual({ incoming: 0.25, outgoing: 0.75 });
    expect(swapAlphas(-1).incoming).toBe(0);
    expect(swapAlphas(3).incoming).toBe(1);
  });
});
