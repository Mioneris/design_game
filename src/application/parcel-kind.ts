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
  /**
   * Zones whose premium look comes in a parcel although a standard one does not: a floor or a wall
   * of a gift is a roll of pattern (Ф11c). Premium takes these before `kindByZone`.
   */
  readonly premiumKindByZone: Readonly<Record<string, ParcelKind>>;
  /**
   * Zones that are a surface (floor, walls): their pattern is not a thing that can stand hidden
   * behind a parcel, so the old one stays until the parcel opens and the new one fades in (`swap`).
   */
  readonly surfaceZones: readonly string[];
  /** A parcel is scaled to the item's footprint; this keeps it between the two. */
  readonly scale: { readonly min: number; readonly max: number };
  /** Where the bubbles of a wrap sit, against the packaging's anchor, base px. */
  readonly bubbles: readonly (readonly [number, number])[];
}

/** The packaging of an item of `zone`; null for a surface, which changes at once. */
export function parcelKindOf(
  config: ParcelsConfig,
  zone: ZoneId,
  premium = false,
): ParcelKind | null {
  return (premium ? config.premiumKindByZone[zone] : undefined) ?? config.kindByZone[zone] ?? null;
}
