import type { Recipe, Zone } from '../domain/content';
import { partSlotId, recipeId, roomTypeId, zoneId } from '../domain/ids';
import type { ArtAsset, ArtManifest } from '../presentation/art-manifest';

/** Premium recipes (STYLE §13.8) have no JSON content yet (9.6): the gallery reads them off the art manifest. */
export const PREMIUM_RECIPES = ['pa', 'pb'] as const;
export type PremiumRecipe = (typeof PREMIUM_RECIPES)[number];

/** One zone's premium item of a style: the synthetic zone (slots from the parts) and the recipe. */
export interface PremiumItem {
  readonly zone: Zone;
  readonly recipe: Recipe;
}

/** Rooms that have premium recipe parts. */
export function premiumRooms(manifest: ArtManifest): string[] {
  return Object.entries(manifest.rooms)
    .filter(([, room]) => Object.values(room.assets).some((a) => a.premium))
    .map(([id]) => id);
}

/** Styles a room has premium recipes for, in manifest order. */
export function premiumStyles(manifest: ArtManifest, room: string): string[] {
  const styles = new Set<string>();
  for (const asset of Object.values(manifest.rooms[room]?.assets ?? {})) {
    if (asset.premium && asset.style) styles.add(asset.style);
  }
  return [...styles];
}

/**
 * The premium items of one room, style and recipe, one per zone. A slot is the `part` of the files
 * (`chairs`), a slot with `back` / `front` files has those passes. The recipe names each slot by
 * its file name without the pass, which is what `recipePartFiles` expects.
 */
export function premiumItems(
  manifest: ArtManifest,
  room: string,
  style: string,
  recipe: PremiumRecipe,
): PremiumItem[] {
  const byZone = new Map<string, [string, ArtAsset][]>();
  for (const [id, asset] of Object.entries(manifest.rooms[room]?.assets ?? {})) {
    if (!asset.premium || asset.style !== style || asset.recipe !== recipe) continue;
    if (asset.zone === null || asset.part === null) continue;
    byZone.set(asset.zone, [...(byZone.get(asset.zone) ?? []), [id, asset]]);
  }
  return [...byZone].map(([zone, files]) => {
    const slots = new Map<string, { order: number; passes: Set<string>; base: string }>();
    for (const [id, asset] of files) {
      const slot = asset.part as string;
      const base = asset.pass ? id.slice(0, -`-${asset.pass}`.length) : id;
      const entry = slots.get(slot) ?? {
        order: asset.slotOrder ?? 0,
        passes: new Set<string>(),
        base,
      };
      entry.order = Math.min(entry.order, asset.slotOrder ?? 0);
      if (asset.pass) entry.passes.add(asset.pass);
      slots.set(slot, entry);
    }
    const ordered = [...slots].sort(([, a], [, b]) => a.order - b.order);
    const parts: Record<string, string> = {};
    for (const [slot, entry] of ordered) parts[slot] = entry.base;
    return {
      zone: {
        id: zoneId(zone),
        shared: false,
        // The lamp lights up: one of its parts declares the shade offset (STYLE §13.3).
        glow: files.some(([, a]) => a.provides?.shadeDX !== undefined),
        slots: ordered.map(([slot, entry]) => ({
          id: partSlotId(slot),
          optional: true,
          passes: [...entry.passes].sort(),
        })),
      },
      recipe: {
        id: recipeId(`${room}/${zone}_${style}_${recipe}`),
        roomTypeId: roomTypeId(room),
        zoneId: zoneId(zone),
        parts,
        altForms: {},
      },
    };
  });
}
