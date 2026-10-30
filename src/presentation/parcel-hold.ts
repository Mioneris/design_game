import type { ParcelsConfig } from '../application/parcel-kind';

/**
 * What the room does with the new item of a zone while its parcel is closed (the packaging is
 * opaque, so the item is never drawn in it): `hide` (it is built out of sight and shows when the
 * parcel opens), `swap` (a floor or a wall: the old pattern stays, the new one waits invisible and
 * fades in over it when the parcel opens).
 */
export type HoldMode = 'hide' | 'swap';

export const isSurfaceZone = (config: Pick<ParcelsConfig, 'surfaceZones'>, zone: string): boolean =>
  config.surfaceZones.includes(zone);

/**
 * A surface is never hidden: hiding its owner would also take the slab and the shell, leaving a
 * hole. Nor is a zone that already shows something (a gift replacing a look): what was there stays
 * until the parcel opens (TZ 29.10.2026, «в зоне до этого остаётся прежний вид»).
 */
export function holdModeFor(surface: boolean, occupied: boolean): HoldMode {
  return surface || occupied ? 'swap' : 'hide';
}

/** Alpha of the new and of the old pattern `progress` (0..1) into the swap: the old one thins as the new one comes. */
export function swapAlphas(progress: number): {
  readonly incoming: number;
  readonly outgoing: number;
} {
  const p = Math.min(1, Math.max(0, progress));
  return { incoming: p, outgoing: 1 - p };
}
