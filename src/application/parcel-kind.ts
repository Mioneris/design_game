import type { ZoneId } from '../domain/ids';

/** How a thing comes packed, and so how the player opens it (TZ, «Распаковка при покупке»). */
export type ParcelKind = 'box' | 'roll' | 'wrap' | 'bubble';

export const PARCEL_KINDS: readonly ParcelKind[] = ['box', 'roll', 'wrap', 'bubble'];

/** content/parcels.json: packaging by zone, the size of a parcel against its item, the bubble spots. */
export interface ParcelsConfig {
  readonly atlas: string;
  /** What a whole style comes in. */
  readonly styleKind: ParcelKind;
  /** A zone that is not here (floor, walls: a surface, not a thing) gets no parcel. */
  readonly kindByZone: Readonly<Record<string, ParcelKind>>;
  /** A parcel is scaled to the item's footprint; this keeps it between the two. */
  readonly scale: { readonly min: number; readonly max: number };
  /** Where the bubbles of a wrap sit, against the packaging's anchor, base px. */
  readonly bubbles: readonly (readonly [number, number])[];
}

/** The packaging of an item of `zone`; null for a surface, which changes at once. */
export function parcelKindOf(config: ParcelsConfig, zone: ZoneId): ParcelKind | null {
  return config.kindByZone[zone] ?? null;
}
