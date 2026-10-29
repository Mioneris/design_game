import type { ParcelKind, ParcelsConfig } from '../application/parcel-kind';

/**
 * What the room does with the new item of a zone while its parcel is closed:
 * `hide` (a box or a roll covers it: it is built out of sight), `show` (a see-through wrap or
 * bubble film: it stands there and falls with the parcel), `swap` (a floor or a wall: the old
 * pattern stays, the new one waits invisible and fades in over it when the parcel opens).
 */
export type HoldMode = 'hide' | 'show' | 'swap';

export const isSurfaceZone = (config: Pick<ParcelsConfig, 'surfaceZones'>, zone: string): boolean =>
  config.surfaceZones.includes(zone);

/** A surface is never hidden: hiding its owner would also take the slab and the shell, leaving a hole. */
export function holdModeFor(kind: ParcelKind, surface: boolean): HoldMode {
  if (surface) return 'swap';
  return kind === 'wrap' || kind === 'bubble' ? 'show' : 'hide';
}

/** Alpha of the new and of the old pattern `progress` (0..1) into the swap: the old one thins as the new one comes. */
export function swapAlphas(progress: number): {
  readonly incoming: number;
  readonly outgoing: number;
} {
  const p = Math.min(1, Math.max(0, progress));
  return { incoming: p, outgoing: 1 - p };
}
